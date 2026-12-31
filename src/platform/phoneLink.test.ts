import { cameraOf } from "../video/cameras";
import { codeFrom, PHONE } from "../video/phone";
import type { JoinRoom } from "./cloud";
import { ABSENT_MS, HERE_MS, PATIENCE_MS, phoneLink, sendToComputer, type Sending } from "./phoneLink";

function rooms() {
  const inside = new Map<string, Set<(message: unknown) => void>>();
  const said: { type: string }[] = [];
  const join: JoinRoom = async (name, heard) => {
    const room = inside.get(name) ?? new Set();
    inside.set(name, room.add(heard));
    return {
      say: (message) => {
        said.push(message as { type: string });
        const copy = JSON.stringify(message);
        for (const other of room) if (other !== heard) queueMicrotask(() => other(JSON.parse(copy)));
      },
      leave: () => void room.delete(heard),
    };
  };
  const people = () => [...inside.values()].reduce((sum, room) => sum + room.size, 0);
  return { join, said, people };
}

const fakeTrack = () => Object.assign(new EventTarget(), { stop: vi.fn<() => void>() }) as unknown as MediaStreamTrack;

class FakePeer extends EventTarget {
  static all: FakePeer[] = [];
  static network = true;
  static refusedWish: string | null = null;
  connectionState = "new";
  iceGatheringState = "complete";
  localDescription: { sdp: string } | null = null;
  sender = {
    getParameters: () => ({ encodings: [{}] }),
    setParameters: vi.fn<(parameters: { degradationPreference: string }) => Promise<void>>(async (wanted) => {
      if (wanted.degradationPreference === FakePeer.refusedWish) throw new TypeError("not a wish");
    }),
    replaceTrack: vi.fn<(track: MediaStreamTrack) => Promise<void>>(async () => {}),
  };
  constructor() {
    super();
    FakePeer.all.push(this);
  }
  addTransceiver = () => ({ sender: this.sender, setCodecPreferences: () => {} });
  createOffer = async () => ({ sdp: `offer ${FakePeer.all.indexOf(this)}` });
  createAnswer = async () => ({ sdp: `answer ${FakePeer.all.indexOf(this)}` });
  setLocalDescription = async (description: { sdp: string }) => void (this.localDescription = description);
  setRemoteDescription = async ({ type, sdp }: { type: string; sdp: string }) => {
    if (type === "offer")
      this.dispatchEvent(
        Object.assign(new Event("track"), { track: fakeTrack(), receiver: { jitterBufferTarget: null } }),
      );
    else if (FakePeer.network)
      for (const peer of [this, FakePeer.all[Number(sdp.split(" ")[1])]!]) peer.turn("connected");
  };
  turn(state: string) {
    this.connectionState = state;
    this.dispatchEvent(new Event("connectionstatechange"));
  }
  close = vi.fn<() => void>();
}

function pair(storage = new Map<string, string>()) {
  const { join, said, people } = rooms();
  const makePeer = () => new FakePeer() as unknown as RTCPeerConnection;
  const computer = () =>
    phoneLink({
      join,
      makePeer,
      page: "https://site/phone.html",
      storage: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => void storage.set(key, value),
        removeItem: (key) => void storage.delete(key),
      },
      newStream: (track) => ({ getVideoTracks: () => [track], getTracks: () => [track] }) as unknown as MediaStream,
    });
  const link = computer();
  const states: Sending[] = [];
  const phone = () =>
    sendToComputer({
      join,
      makePeer,
      code: codeFrom(new URL(link.link()).hash)!,
      track: fakeTrack(),
      told: (state) => states.push(state),
    });
  return { link, computer, phone, states, said, people };
}

const outcome = (promise: Promise<unknown>) =>
  promise.then(
    () => "opened",
    (error: Error) => error.name,
  );

beforeEach(() => {
  vi.useFakeTimers();
  FakePeer.all = [];
  FakePeer.network = true;
  FakePeer.refusedWish = null;
});
afterEach(() => vi.useRealTimers());

describe("a phone as the camera", () => {
  it("connects whichever side comes first, and the picture is known as the phone's", async () => {
    for (const first of ["phone", "computer"]) {
      const { link, phone, states } = pair();
      if (first === "phone") phone();
      const opened = link.open();
      if (first === "computer") phone();
      await vi.advanceTimersByTimeAsync(HERE_MS);
      expect(cameraOf(await opened)).toEqual(PHONE);
      expect(states.at(-1)).toBe("sending");
    }
  });

  it("keeps one code, so a phone paired once finds the computer again", () => {
    const storage = new Map<string, string>();
    const { link, computer } = pair(storage);
    expect(computer().link()).toBe(link.link());
    expect(pair().link.link()).not.toBe(link.link());
  });

  it("is listed as a camera only once it has worked", async () => {
    const { link, phone } = pair();
    expect(link.used()).toBe(false);
    phone();
    const opened = link.open();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    await opened;
    expect(link.used()).toBe(true);
  });

  it("is not there when no phone answers, and leaves the room", async () => {
    const { link, people } = pair();
    const opened = outcome(link.open());
    await vi.advanceTimersByTimeAsync(ABSENT_MS);
    expect(await opened).toBe("NotFoundError");
    expect(people()).toBe(0);
  });

  it("is not there when the network keeps the two apart, and the phone goes on looking", async () => {
    FakePeer.network = false;
    const { link, phone, states } = pair();
    phone();
    const opened = outcome(link.open());
    await vi.advanceTimersByTimeAsync(PATIENCE_MS + HERE_MS);
    expect(await opened).toBe("NotFoundError");
    expect(states.at(-1)).toBe("looking");
  });

  it("ends like an unplugged camera when the phone leaves", async () => {
    const { link, phone } = pair();
    const mine = phone();
    const opened = link.open();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    const track = (await opened).getVideoTracks()[0]!;
    const ended = vi.fn<() => void>();
    track.addEventListener("ended", ended);
    mine.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(ended).toHaveBeenCalledTimes(1);
  });

  it("lives through a short drop in the connection, but not a long one", async () => {
    const { link, phone, states } = pair();
    phone();
    const opened = link.open();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    const ended = vi.fn<() => void>();
    (await opened).getVideoTracks()[0]!.addEventListener("ended", ended);
    const both = (state: string) => FakePeer.all.forEach((peer) => peer.turn(state));
    both("disconnected");
    await vi.advanceTimersByTimeAsync(1_000);
    both("connected");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(ended).not.toHaveBeenCalled();
    both("disconnected");
    await vi.advanceTimersByTimeAsync(4_000);
    expect(ended).toHaveBeenCalledTimes(1);
    expect(states.at(-1)).toBe("looking");
  });

  it("goes back to looking when the computer turns its camera off, and connects again", async () => {
    const { link, phone, states } = pair();
    phone();
    const first = link.open();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    const track = (await first).getVideoTracks()[0]!;
    const ended = vi.fn<() => void>();
    track.addEventListener("ended", ended);
    track.stop();
    await vi.advanceTimersByTimeAsync(0);
    expect(ended).not.toHaveBeenCalled();
    expect(states.at(-1)).toBe("looking");
    const second = outcome(link.open());
    await vi.advanceTimersByTimeAsync(HERE_MS);
    expect(await second).toBe("opened");
  });

  it("stays with the window that has it when a second window asks", async () => {
    const { link, computer, phone, states } = pair();
    phone();
    const first = link.open();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    await first;
    const second = outcome(computer().open());
    await vi.advanceTimersByTimeAsync(ABSENT_MS);
    expect(await second).toBe("NotFoundError");
    expect(states.at(-1)).toBe("sending");
  });

  it("is found while the code is shown, and looking can be stopped", async () => {
    const { link, phone, people } = pair();
    const found = outcome(link.find(new AbortController().signal));
    const given = new AbortController();
    const stopped = outcome(pair().link.find(given.signal));
    given.abort();
    expect(await stopped).toBe("AbortError");
    phone();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    expect(await found).toBe("opened");
    expect(people()).toBe(1);
  });

  it("asks to keep the full picture when the phone is busy, also on a browser that knows only the older wish", async () => {
    FakePeer.refusedWish = "maintain-framerate-and-resolution";
    const { link, phone } = pair();
    phone();
    const opened = link.open();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    await opened;
    const asked = FakePeer.all.flatMap((peer) => peer.sender.setParameters.mock.calls.map(([wish]) => wish));
    expect(asked.at(-1)).toMatchObject({
      degradationPreference: "maintain-resolution",
      encodings: [{ maxFramerate: 60 }],
    });
  });

  it("swaps between the front and back camera without connecting again", async () => {
    const { link, phone } = pair();
    const mine = phone();
    const opened = link.open();
    await vi.advanceTimersByTimeAsync(HERE_MS);
    await opened;
    const other = fakeTrack();
    mine.use(other);
    expect(FakePeer.all).toHaveLength(2);
    expect(FakePeer.all.some((peer) => peer.sender.replaceTrack.mock.calls.flat().includes(other))).toBe(true);
  });
});
