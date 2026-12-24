import { createBrowserPlatform } from "./browser";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves } from "../cube/moves";
import { MOVE_MS } from "../cube/turnQueue";

type FakePlayer = HTMLElement & { calls: string[]; experimentalSetupAlg?: string; alg?: string; tempoScale?: number };
const players: FakePlayer[] = [];
const spun: string[] = [];
const black = (opacity: number) => ({
  color: { getHex: () => 0 },
  opacity,
  transparent: opacity < 1,
  needsUpdate: false,
});
const parts = { body: black(0.3), sticker: { color: { getHex: () => 0xff0000 }, opacity: 0.5, transparent: true } };

vi.mock("cubing/twisty", () => ({
  TwistyPlayer: function TwistyPlayer(props: object) {
    const player = Object.assign(document.createElement("twisty-player"), props, {
      calls: [] as string[],
      experimentalAddMove(move: string, options: { cancel: boolean }) {
        player.calls.push(`add ${move} cancel ${options.cancel}`);
      },
      async experimentalCurrentVantages() {
        return [{ scheduleRender: () => void spun.push("draw") }];
      },
      async experimentalCurrentThreeJSPuzzleObject() {
        return {
          quaternion: { set: (...to: number[]) => void spun.push(`set ${to.join(",")}`) },
          rotateOnWorldAxis: ({ x, y, z }: { x: number; y: number; z: number }, angle: number) =>
            void spun.push(`${angle.toFixed(2)} about ${[x, y, z].map((n) => n.toFixed(2)).join(",")}`),
          traverse: (visit: (object: { material?: object }) => void) => {
            visit({});
            visit({ material: parts.body });
            visit({ material: parts.sticker });
          },
        };
      },
    });
    players.push(player);
    return player;
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("download", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => "blob:saved-file");
    URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("attaches the link to the page while it is clicked, then removes it", () => {
    let attachedWhileClicking = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      attachedWhileClicking = this.isConnected;
    });

    createBrowserPlatform().download("cstimer_20260101_000000.txt", "text");

    expect(click).toHaveBeenCalledTimes(1);
    expect(attachedWhileClicking).toBe(true);
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("names the file and keeps its URL alive until the download has had time to start", () => {
    let named: { href: string; download: string | null } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      named = { href: this.href, download: this.getAttribute("download") };
    });

    createBrowserPlatform().download("cstimer_20260101_000000.txt", "text");

    expect(named).toEqual({ href: "blob:saved-file", download: "cstimer_20260101_000000.txt" });
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:saved-file");
  });
});

describe("fullscreen", () => {
  afterEach(() => {
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("stays as it is when the browser refuses to go fullscreen", async () => {
    const request = vi.fn<() => Promise<void>>(() => Promise.reject(new Error("not allowed in this frame")));
    document.documentElement.requestFullscreen = request;

    expect(() => createBrowserPlatform().toggleFullscreen()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("speech", () => {
  type Voice = { lang: string; name: string };

  class FakeUtterance {
    voice: Voice | null = null;
    volume = 1;
    constructor(public text: string) {}
  }

  it("uses the voices that arrive after the platform was created, when the browser reports them", () => {
    let voices: Voice[] = [];
    let onVoicesChanged: () => void = () => {};
    const synth = {
      getVoices: () => voices,
      addEventListener: (_: string, handler: () => void) => (onVoicesChanged = handler),
      cancel: vi.fn<() => void>(),
      speak: vi.fn<(u: FakeUtterance) => void>(),
    };
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

    const { speak } = createBrowserPlatform();
    voices = [
      { lang: "en-GB", name: "Hazel" },
      { lang: "fr-FR", name: "Amelie" },
    ];
    onVoicesChanged();
    speak("20 seconds", "female", 50);

    const utterance = synth.speak.mock.calls[0]![0];
    expect(utterance.voice?.name).toBe("Hazel");
    expect(utterance.volume).toBe(0.5);
  });

  it("stays silent in a browser without speech", () => {
    expect(() => createBrowserPlatform().speak("8 seconds", "male", 100)).not.toThrow();
  });
});

describe("storage", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("saves to localStorage when it works", () => {
    createBrowserPlatform().storage.setItem("cubemetrics.test", "kept");
    expect(localStorage.getItem("cubemetrics.test")).toBe("kept");
  });

  it("keeps working in memory when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const { storage } = createBrowserPlatform();

    storage.setItem("k", "v");
    expect(storage.getItem("k")).toBe("v");
    storage.removeItem("k");
    expect(storage.getItem("k")).toBeNull();
  });
});

describe("camera", () => {
  it("asks for video only, at 1280×720 and 60 fps if the camera can", async () => {
    const stream = {} as MediaStream;
    const getUserMedia = vi.fn<MediaDevices["getUserMedia"]>(async () => stream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });

    await expect(createBrowserPlatform().openCamera()).resolves.toBe(stream);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
  });

  it("passes on the browser's refusal", async () => {
    const denied = new DOMException("Permission denied", "NotAllowedError");
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => Promise.reject(denied) } });

    await expect(createBrowserPlatform().openCamera()).rejects.toBe(denied);
  });

  it("refuses instead of throwing where the page has no camera API, as over plain http", async () => {
    vi.stubGlobal("navigator", {});

    await expect(createBrowserPlatform().openCamera()).rejects.toBeInstanceOf(TypeError);
  });
});

describe("video file", () => {
  it("plays the file from an object URL that is revoked when released", () => {
    URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => "blob:solve-video");
    URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
    const file = new File(["frames"], "solve.mp4", { type: "video/mp4" });

    const opened = createBrowserPlatform().openVideoFile(file);

    expect(URL.createObjectURL).toHaveBeenCalledWith(file);
    expect(opened.url).toBe("blob:solve-video");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    opened.release();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:solve-video");
  });
});

describe("record", () => {
  it("records in VP8, which starts without stalling the camera the way VP9 does, when the browser has it", () => {
    const made: { mimeType?: string }[] = [];
    vi.stubGlobal(
      "MediaRecorder",
      Object.assign(
        function MediaRecorder(_: MediaStream, options: { mimeType?: string }) {
          made.push(options);
          return { start: () => {}, mimeType: options.mimeType, state: "recording" };
        },
        { isTypeSupported: (type: string) => type.startsWith("video/webm") },
      ),
    );
    createBrowserPlatform().record({} as MediaStream);
    expect(made).toEqual([{ mimeType: "video/webm;codecs=vp8" }]);
  });
});

describe("showCube", () => {
  beforeEach(() => void (players.length = 0));

  it("shows the position from the calls made before the 3D cube loaded, then animates each move without merging it", async () => {
    const host = document.createElement("div");
    const view = createBrowserPlatform().showCube(host);
    view.jump("F2 D L' x2");
    view.turn("R");
    await vi.waitFor(() => expect(players).toHaveLength(1));
    const [player] = players;
    expect(player).toMatchObject({ experimentalSetupAlg: "F2 D L' x2 R", alg: "" });
    await new Promise((resolve) => setTimeout(resolve, MOVE_MS));
    view.turn("U'");
    expect(player!.calls).toEqual(["add U' cancel false"]);
    view.jump("F2 D");
    expect(player).toMatchObject({ experimentalSetupAlg: "F2 D", alg: "" });
  });

  it("turns quickly, one move after another, and lets the next wait until the last is done", async () => {
    const view = createBrowserPlatform().showCube(document.createElement("div"));
    await vi.waitFor(() => expect(players).toHaveLength(1));
    vi.useFakeTimers();
    view.turn("R");
    view.turn("U");
    expect(players[0]!.calls).toEqual(["add R cancel false"]);
    expect(players[0]!.tempoScale).toBeCloseTo(500 / MOVE_MS);
    vi.advanceTimersByTime(MOVE_MS);
    expect(players[0]!.calls).toEqual(["add R cancel false", "add U cancel false"]);
  });

  it("turns M2 upward at the front, and keeps the position it was given as written", async () => {
    const view = createBrowserPlatform().showCube(document.createElement("div"));
    await vi.waitFor(() => expect(players).toHaveLength(1));
    const [player] = players;
    view.jump("M2 U");
    expect(player).toMatchObject({ experimentalSetupAlg: "M2 U", alg: "" });
    vi.useFakeTimers();
    for (const move of ["M2", "M", "M'"]) {
      player!.calls.length = 0;
      view.turn(move);
      vi.advanceTimersByTime(MOVE_MS);
      expect(player!.calls).toEqual([`add ${move === "M2" ? "M2'" : move} cancel false`]);
    }
  });

  it("leaves the cube in the same position whichever way M2 turns", () => {
    expect(applyMoves(scrambleToFacelets("R U"), parseMoves("M2'"))).toBe(
      applyMoves(scrambleToFacelets("R U"), parseMoves("M2")),
    );
  });

  it("looks at the front face from straight ahead and down onto the top, as the solver sees the cube", async () => {
    createBrowserPlatform().showCube(document.createElement("div"));
    await vi.waitFor(() => expect(players).toHaveLength(1));
    expect(players[0]).toMatchObject({ cameraLongitude: 0, cameraLatitude: 35 });
  });

  it("draws the cube's body solid black, leaving the stickers alone", async () => {
    createBrowserPlatform().showCube(document.createElement("div"));
    await vi.waitFor(() => expect(parts.body.opacity).toBe(1));
    expect(parts.body).toMatchObject({ transparent: false, needsUpdate: true });
    expect(parts.sticker).toMatchObject({ opacity: 0.5, transparent: true });
  });

  it("takes the cube out when stopped", async () => {
    const host = document.createElement("div");
    const view = createBrowserPlatform().showCube(host);
    await vi.waitFor(() => expect(host.children).toHaveLength(1));
    view.stop();
    expect(host.children).toHaveLength(0);
  });
});

describe("showReplay", () => {
  beforeEach(() => {
    players.length = 0;
    spun.length = 0;
  });

  async function replay() {
    const host = Object.assign(document.createElement("div"), { setPointerCapture: () => {} });
    const view = createBrowserPlatform().showReplay(host);
    view.load("F2 D", ["R", "U", "U"]);
    view.at(1.5);
    await vi.waitFor(() => expect(spun).toEqual(["draw"]));
    const drag = (type: string, clientX = 0, clientY = 0) =>
      host.dispatchEvent(new MouseEvent(type, { clientX, clientY }));
    return { host, view, drag, player: players[0]! };
  }

  it("shows the solve part way through a turn, also when asked before the 3D cube loaded", async () => {
    const { view, player } = await replay();
    expect(player).toMatchObject({ experimentalSetupAlg: "F2 D", alg: "R U U", timestamp: 1500 });
    view.at(0.25);
    expect(player).toMatchObject({ timestamp: 250 });
    view.load("L", ["D"]);
    expect(player).toMatchObject({ experimentalSetupAlg: "L", alg: "D" });
  });

  it("looks from the front, a little above and to the left, and turns the cube freely instead of the camera", async () => {
    const { player, drag } = await replay();
    expect(player).toMatchObject({ cameraLongitude: -27, cameraLatitude: 30, experimentalDragInput: "none" });
    drag("pointermove", 500, 500);
    expect(spun).toEqual(["draw"]);
    spun.length = 0;
    drag("pointerdown", 100, 100);
    for (const y of [300, 500, 700]) drag("pointermove", 100, y);
    drag("pointerup", 100, 700);
    drag("pointermove", 100, 900);
    expect(spun.filter((call) => call === "2.00 about 0.89,0.00,0.45")).toHaveLength(3);
    expect(spun.filter((call) => call === "draw")).toHaveLength(3);
  });

  it("turns the cube back to the starting view, and takes it out when stopped", async () => {
    const { host, view } = await replay();
    view.turnBack();
    expect(spun.slice(-2)).toEqual(["set 0,0,0,1", "draw"]);
    view.stop();
    expect(host.children).toHaveLength(0);
  });
});
