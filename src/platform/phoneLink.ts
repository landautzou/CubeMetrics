import type { Store } from "../storage/solveStore";
import { named } from "../video/cameras";
import {
  fromComputer,
  fromPhone,
  isCode,
  MOST_KBPS,
  newCode,
  PHONE,
  roomOf,
  sharpFromTheStart,
  turnedByPhone,
  type FromComputer,
  type FromPhone,
} from "../video/phone";
import type { JoinRoom, Room } from "./cloud";

const CODE_KEY = "cubemetrics.phone";
const USED_KEY = "cubemetrics.phone.used";
export const HERE_MS = 2_000;
export const ABSENT_MS = 5_000;
export const PATIENCE_MS = 12_000;
const LOST_MS = 4_000;
const ADDRESSES_MS = 1_500;

export type MakePeer = () => RTCPeerConnection;
const browserPeer: MakePeer = () => new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }] });

async function withAddresses(peer: RTCPeerConnection): Promise<string> {
  if (peer.iceGatheringState !== "complete")
    await new Promise<void>((resolve) => {
      const late = setTimeout(resolve, ADDRESSES_MS);
      peer.addEventListener("icegatheringstatechange", () => {
        if (peer.iceGatheringState !== "complete") return;
        clearTimeout(late);
        resolve();
      });
    });
  return peer.localDescription!.sdp;
}

function watchConnection(peer: RTCPeerConnection, told: { connected: () => void; lost: () => void }) {
  let lost: ReturnType<typeof setTimeout> | undefined;
  peer.addEventListener("connectionstatechange", () => {
    clearTimeout(lost);
    const { connectionState } = peer;
    if (connectionState === "connected") told.connected();
    if (connectionState === "failed" || connectionState === "closed") told.lost();
    if (connectionState === "disconnected") lost = setTimeout(told.lost, LOST_MS);
  });
  return () => clearTimeout(lost);
}

function sharedRoom(join: JoinRoom, name: string) {
  const listeners = new Set<(message: unknown) => void>();
  let room: Promise<Room> | null = null;
  return async (heard: (message: unknown) => void) => {
    listeners.add(heard);
    room ??= join(name, (message) => [...listeners].forEach((listener) => listener(message)));
    const joined = room;
    const leave = () => {
      if (!listeners.delete(heard) || listeners.size > 0 || room !== joined) return;
      room = null;
      void joined.then((mine) => mine.leave()).catch(() => {});
    };
    try {
      return { say: (await joined).say, leave };
    } catch (error) {
      if (room === joined) room = null;
      listeners.delete(heard);
      throw error;
    }
  };
}

export interface PhoneLink {
  link: () => string;
  used: () => boolean;
  find: (signal: AbortSignal) => Promise<void>;
  open: () => Promise<MediaStream>;
}

const notThere = () => new DOMException("the phone did not answer", "NotFoundError");

function keptCode(storage: Store): string {
  const read = () => {
    try {
      return storage.getItem(CODE_KEY);
    } catch {
      return null;
    }
  };
  const kept = read();
  if (isCode(kept)) return kept;
  const code = newCode(crypto.getRandomValues(new Uint8Array(16)));
  try {
    storage.setItem(CODE_KEY, code);
  } catch {}
  return code;
}

export function phoneLink(options: {
  join: JoinRoom;
  storage: Store;
  page: string;
  makePeer?: MakePeer;
  newStream?: (track: MediaStreamTrack) => MediaStream;
}): PhoneLink {
  const {
    join,
    storage,
    page,
    makePeer = browserPeer,
    newStream = (track: MediaStreamTrack) => new MediaStream([track]),
  } = options;
  const code = keptCode(storage);
  const enter = sharedRoom(join, roomOf(code));

  const find = async (signal: AbortSignal) => {
    let phoneIsHere = () => {};
    const here = new Promise<void>((resolve) => (phoneIsHere = resolve));
    const { leave } = await enter((raw) => {
      if (fromPhone(raw)?.type === "here") phoneIsHere();
    });
    const stopped = new Promise<never>((_, reject) => {
      const stop = () => reject(new DOMException("no longer looking", "AbortError"));
      if (signal.aborted) stop();
      signal.addEventListener("abort", stop);
    });
    await Promise.race([here, stopped]).finally(leave);
  };

  const open = () =>
    new Promise<MediaStream>((resolve, reject) => {
      const session = crypto.randomUUID();
      let peer: RTCPeerConnection | null = null;
      let track: MediaStreamTrack | null = null;
      let answered = false;
      let given = false;
      let over = false;
      let leave = () => {};
      let say: (message: FromComputer) => void = () => {};
      let stopWatching = () => {};

      const finish = () => {
        if (over) return false;
        over = true;
        clearTimeout(patience);
        stopWatching();
        window.removeEventListener("pagehide", letGo);
        say({ type: "bye", session });
        leave();
        peer?.close();
        return true;
      };
      const letGo = () => void finish();
      const lose = () => {
        if (!finish()) return;
        if (given) track!.dispatchEvent(new Event("ended"));
        else reject(notThere());
      };
      let patience = setTimeout(lose, ABSENT_MS);
      const wait = () => {
        clearTimeout(patience);
        patience = setTimeout(lose, PATIENCE_MS);
      };
      window.addEventListener("pagehide", letGo);

      const give = () => {
        if (over || given || !track) return;
        given = true;
        clearTimeout(patience);
        const stop = track.stop.bind(track);
        track.stop = () => {
          stop();
          letGo();
        };
        try {
          storage.setItem(USED_KEY, "1");
        } catch {}
        resolve(named(newStream(track), PHONE));
      };
      const answer = async (sdp: string) => {
        const mine = makePeer();
        peer = mine;
        mine.addEventListener("track", (event) => {
          track = event.track;
          if ("jitterBufferTarget" in event.receiver) event.receiver.jitterBufferTarget = 0;
        });
        stopWatching = watchConnection(mine, { connected: give, lost: lose });
        await mine.setRemoteDescription({ type: "offer", sdp: turnedByPhone(sdp) });
        await mine.setLocalDescription(await mine.createAnswer());
        say({ type: "answer", session, sdp: sharpFromTheStart(await withAddresses(mine)) });
      };

      enter((raw) => {
        const message = fromPhone(raw);
        if (over || !message) return;
        if (message.type === "here" && !peer) {
          if (!answered) wait();
          answered = true;
          say({ type: "ready", session });
        }
        if (message.type === "offer" && message.session === session && !peer) answer(message.sdp).catch(lose);
        if (message.type === "gone" && peer) lose();
      }).then((room) => {
        ({ say, leave } = room);
        if (over) leave();
      }, lose);
    });

  return {
    link: () => `${page}#${code}`,
    used: () => {
      try {
        return storage.getItem(USED_KEY) !== null;
      } catch {
        return false;
      }
    },
    find,
    open,
  };
}

export type Sending = "looking" | "connecting" | "sending" | "offline";

export interface PhoneEnd {
  use: (track: MediaStreamTrack) => void;
  stop: () => void;
}

const isH264 = ({ mimeType }: { mimeType: string }) => mimeType.toLowerCase() === "video/h264";

function preferQuickFormat(sender: RTCRtpTransceiver) {
  const formats = globalThis.RTCRtpSender?.getCapabilities?.("video")?.codecs;
  if (!formats) return;
  try {
    sender.setCodecPreferences([...formats.filter(isH264), ...formats.filter((format) => !isH264(format))]);
  } catch {}
}

const KEEP_SHARP = ["maintain-framerate-and-resolution", "maintain-resolution"] as RTCDegradationPreference[];

async function sendSharp(sender: RTCRtpSender) {
  for (const degradationPreference of KEEP_SHARP) {
    const parameters = Object.assign(sender.getParameters(), { degradationPreference });
    for (const encoding of parameters.encodings)
      Object.assign(encoding, { maxBitrate: MOST_KBPS * 1000, maxFramerate: 60 });
    try {
      return await sender.setParameters(parameters);
    } catch {}
  }
}

export function sendToComputer(options: {
  join: JoinRoom;
  code: string;
  track: MediaStreamTrack;
  told: (state: Sending) => void;
  makePeer?: MakePeer;
}): PhoneEnd {
  const { join, code, told, makePeer = browserPeer } = options;
  let { track } = options;
  let now: { session: string; peer: RTCPeerConnection; sender: RTCRtpSender; since: number; close: () => void } | null =
    null;
  let connected = false;
  let over = false;
  let room: Room | null = null;
  const say = (message: FromPhone) => room?.say(message);

  const look = () => {
    now?.close();
    now = null;
    connected = false;
    if (!over) told("looking");
  };
  const offer = async (session: string) => {
    now?.close();
    told("connecting");
    const peer = makePeer();
    const transceiver = peer.addTransceiver(track, { direction: "sendonly" });
    preferQuickFormat(transceiver);
    const mine = () => now?.peer === peer;
    const stopWatching = watchConnection(peer, {
      connected: () => {
        if (!mine()) return;
        connected = true;
        told("sending");
      },
      lost: () => mine() && look(),
    });
    const close = () => {
      stopWatching();
      peer.close();
    };
    now = { session, peer, sender: transceiver.sender, since: Date.now(), close };
    await peer.setLocalDescription(await peer.createOffer());
    const sdp = await withAddresses(peer);
    if (mine()) say({ type: "offer", session, sdp });
  };
  const heard = (raw: unknown) => {
    const message = fromComputer(raw);
    if (over || !message) return;
    if (message.type === "ready" && !now) return void offer(message.session).catch(look);
    if (now?.session !== message.session) return;
    if (message.type === "bye") look();
    if (message.type === "answer") {
      const { peer, sender } = now;
      peer
        .setRemoteDescription({ type: "answer", sdp: message.sdp })
        .then(() => sendSharp(sender))
        .catch(look);
    }
  };
  const beat = () => {
    if (over || connected) return;
    if (now && Date.now() - now.since > PATIENCE_MS) look();
    if (!now) say({ type: "here" });
  };
  const enter = () =>
    join(roomOf(code), heard).then(
      (joined) => {
        if (over) return joined.leave();
        room = joined;
        told("looking");
        beat();
      },
      () => {
        if (over) return;
        told("offline");
        again = setTimeout(enter, 2 * HERE_MS);
      },
    );
  let again: ReturnType<typeof setTimeout> | undefined;
  const beating = setInterval(beat, HERE_MS);
  void enter();

  return {
    use: (next) => {
      track = next;
      void now?.sender.replaceTrack(next);
    },
    stop: () => {
      if (over) return;
      say({ type: "gone" });
      over = true;
      clearInterval(beating);
      clearTimeout(again);
      now?.close();
      room?.leave();
    },
  };
}
