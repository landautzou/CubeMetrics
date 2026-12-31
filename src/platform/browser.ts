import type { SolveStore, Store } from "../storage/solveStore";
import { browserAnalysis, type AnalysisPlatform } from "./analysis";
import { browserSolveStore } from "./browserSolveStore";
import { browserInstall, type InstallOffer } from "./install";
import { browserLook, type LookPlatform } from "./look";
import { choicesFrom, type CameraChoice } from "../video/cameras";
import { PHONE } from "../video/phone";
import { browserAccount, type AccountPlatform } from "./account";
import { hasCloud, joinRoom } from "./cloud";
import { phoneLink, type PhoneLink } from "./phoneLink";
import { pieceName } from "../cube/moves";
import type { ReplayView, Shades } from "../cube/view";

export type { Store, AnalysisPlatform, LookPlatform };

export interface Recording {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

type VoiceKind = "male" | "female";

export interface CameraList {
  list: () => Promise<CameraChoice[]>;
  watch: (changed: () => void) => () => void;
}

export interface Platform {
  now: () => number;
  today: () => Date;
  nextScramble: () => Promise<string>;
  scrambleTo: (setup: string) => Promise<string>;
  storage: Store;
  solveStore: SolveStore;
  record: (stream: MediaStream) => Recording;
  speak: (text: string, voice: VoiceKind, volume: number) => void;
  download: (filename: string, content: string | Blob) => void;
  clipboard: (text: string) => Promise<void>;
  openUrl: (url: string) => void;
  confirm: (message: string) => boolean;
  toggleFullscreen: () => void;
  openCamera: (id?: string) => Promise<MediaStream>;
  cameras?: CameraList;
  phone?: Pick<PhoneLink, "link" | "find">;
  account?: AccountPlatform;
  openVideoFile: (file: File) => { url: string; release: () => void };
  showReplay: (host: HTMLElement) => ReplayView;
  analysis?: AnalysisPlatform;
  install?: InstallOffer;
  look?: LookPlatform;
}

export function createBrowserPlatform(): Platform {
  const storage = browserStorage();
  const phone = hasCloud ? phoneLink({ join: joinRoom, storage, page: phonePage() }) : undefined;
  return {
    now: () => performance.now(),
    today: () => new Date(),
    nextScramble,
    scrambleTo,
    storage,
    solveStore: browserSolveStore(),
    record,
    speak: createSpeaker(),
    download,
    clipboard: (text) => navigator.clipboard.writeText(text),
    openUrl: (url) => void window.open(url, "_blank", "noopener"),
    confirm: (message) => window.confirm(message),
    toggleFullscreen,
    openCamera: (id) => (phone && id === PHONE.id ? phone.open() : openCamera(id)),
    cameras: browserCameras(() => phone?.used() ?? false),
    ...(phone ? { phone } : {}),
    ...(hasCloud ? { account: browserAccount() } : {}),
    openVideoFile,
    showReplay,
    analysis: browserAnalysis(),
    install: browserInstall(),
    look: browserLook(),
  };
}

async function nextScramble(): Promise<string> {
  const { randomScrambleForEvent } = await import("cubing/scramble");
  return (await randomScrambleForEvent("333")).toString();
}

async function scrambleTo(setup: string): Promise<string> {
  const [{ experimentalSolve3x3x3IgnoringCenters }, { cube3x3x3 }] = await Promise.all([
    import("cubing/search"),
    import("cubing/puzzles"),
  ]);
  const cube = (await cube3x3x3.kpuzzle()).defaultPattern().applyAlg(setup);
  const solution = await experimentalSolve3x3x3IgnoringCenters(cube);
  return solution.invert().toString().replaceAll("2'", "2");
}

function browserStorage(): Store {
  try {
    const probe = "cubemetrics.probe";
    localStorage.setItem(probe, probe);
    localStorage.removeItem(probe);
    return localStorage;
  } catch {
    const memory = new Map<string, string>();
    return {
      getItem: (k) => memory.get(k) ?? null,
      setItem: (k, v) => void memory.set(k, v),
      removeItem: (k) => void memory.delete(k),
    };
  }
}

const FEMALE_VOICE = /zira|aria|jenny|hazel|susan|eva|female|samantha|victoria|karen|moira|tessa|libby|sonia|michelle/i;

function createSpeaker(): Platform["speak"] {
  if (!("speechSynthesis" in window)) return () => {};
  let voices = speechSynthesis.getVoices();
  speechSynthesis.addEventListener("voiceschanged", () => (voices = speechSynthesis.getVoices()));
  return (text, voice, volume) => {
    const english = (voices.length ? voices : speechSynthesis.getVoices()).filter((v) => v.lang.startsWith("en"));
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = english.find((v) => FEMALE_VOICE.test(v.name) === (voice === "female")) ?? english[0] ?? null;
    utterance.volume = volume / 100;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  };
}

function download(filename: string, content: string | Blob) {
  const url = URL.createObjectURL(typeof content === "string" ? new Blob([content], { type: "text/plain" }) : content);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function toggleFullscreen() {
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  done.catch(() => {});
}

const PICTURE: MediaTrackConstraints = {
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 60 },
};

async function openCamera(id?: string): Promise<MediaStream> {
  const video = id ? { ...PICTURE, deviceId: { exact: id } } : PICTURE;
  return navigator.mediaDevices.getUserMedia({ audio: false, video });
}

const phonePage = () => new URL(`${import.meta.env.BASE_URL}phone.html`, location.href).href;

function browserCameras(phoneUsed: () => boolean): CameraList {
  return {
    list: async () => [
      ...choicesFrom((await navigator.mediaDevices?.enumerateDevices()) ?? []),
      ...(phoneUsed() ? [PHONE] : []),
    ],
    watch: (changed) => {
      navigator.mediaDevices?.addEventListener("devicechange", changed);
      return () => navigator.mediaDevices?.removeEventListener("devicechange", changed);
    },
  };
}

const RECORDING_TYPES = ["video/webm;codecs=vp8", "video/webm;codecs=vp9", "video/webm", "video/mp4"];

function record(stream: MediaStream): Recording {
  const mimeType = RECORDING_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : {});
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.start(1000);
  const footage = () => new Blob(chunks, { type: recorder.mimeType });
  return {
    stop: () =>
      new Promise((resolve, reject) => {
        if (recorder.state === "inactive") return resolve(footage());
        recorder.onstop = () => resolve(footage());
        recorder.onerror = () => reject(new Error("the recording failed"));
        recorder.stop();
      }),
    cancel: () => {
      recorder.ondataavailable = null;
      if (recorder.state !== "inactive") recorder.stop();
      chunks.length = 0;
    },
  };
}

function openVideoFile(file: File) {
  const url = URL.createObjectURL(file);
  return { url, release: () => URL.revokeObjectURL(url) };
}

type Player = HTMLElement & {
  experimentalSetupAlg: string;
  alg: string;
  experimentalCurrentThreeJSPuzzleObject: () => Promise<ThreeObject>;
  experimentalCurrentVantages: () => Promise<Iterable<{ scheduleRender: () => void }>>;
  timestamp: number;
};

interface Paint {
  color: { setHex: (hex: number) => void; multiplyScalar: (by: number) => void };
  clone: () => Paint;
}

interface ThreeObject {
  kpuzzleFaceletInfo: Record<keyof typeof PIECE_ORDER, readonly (readonly { facelet: { material: Paint } }[])[]>;
  quaternion: { set: (x: number, y: number, z: number, w: number) => void };
  rotateOnWorldAxis: (axis: { x: number; y: number; z: number }, angle: number) => void;
  material?: { color?: { getHex: () => number }; opacity: number; transparent: boolean; needsUpdate: boolean };
  traverse: (visit: (object: ThreeObject) => void) => void;
}

const PLAIN = {
  background: "none",
  controlPanel: "none",
  hintFacelets: "none",
  viewerLink: "none",
} as const;

const FRONT_LEFT = { cameraLongitude: -19, cameraLatitude: 33 };
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const [LONGITUDE, LATITUDE] = [radians(FRONT_LEFT.cameraLongitude), radians(FRONT_LEFT.cameraLatitude)];
const SCREEN_RIGHT = { x: Math.cos(LONGITUDE), y: 0, z: -Math.sin(LONGITUDE) };
const CUBE_UP = { x: 0, y: 1, z: 0 };
const PIECE_ORDER = {
  EDGES: ["UF", "UR", "UB", "UL", "DF", "DR", "DB", "DL", "FR", "FL", "BR", "BL"],
  CORNERS: ["UFR", "URB", "UBL", "ULF", "DRF", "DFL", "DLB", "DBR"],
} as const;
const NEXT_BRIGHTNESS = 0.5;
const HIDDEN = 0x474e5a;
const RADIANS_PER_PX = 0.01;
const QUARTER_TURN_MS = 1000;

function solidBody(puzzle: ThreeObject) {
  puzzle.traverse(({ material }) => {
    if (material?.color?.getHex() !== 0 || material.opacity >= 1) return;
    material.opacity = 1;
    material.transparent = false;
    material.needsUpdate = true;
  });
}

function shader(puzzle: ThreeObject) {
  const stickers = (["EDGES", "CORNERS"] as const).flatMap((orbit) =>
    PIECE_ORDER[orbit].flatMap((faces, i) =>
      puzzle.kpuzzleFaceletInfo[orbit][i]!.map(({ facelet }) => {
        const next = facelet.material.clone();
        next.color.multiplyScalar(NEXT_BRIGHTNESS);
        const hidden = facelet.material.clone();
        hidden.color.setHex(HIDDEN);
        return { name: pieceName(faces), facelet, paints: { full: facelet.material, next, hidden } };
      }),
    ),
  );
  return (shades: Shades) => {
    for (const { name, facelet, paints } of stickers) facelet.material = paints[shades.get(name) ?? "full"];
  };
}

function freeDrag(host: HTMLElement, turnView: (right: number, down: number) => void) {
  let from: { x: number; y: number } | null = null;
  host.style.touchAction = "none";
  host.addEventListener("pointerdown", (e) => {
    from = { x: e.clientX, y: e.clientY };
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener("pointermove", (e) => {
    if (!from) return;
    turnView((e.clientX - from.x) * RADIANS_PER_PX, (e.clientY - from.y) * RADIANS_PER_PX);
    from = { x: e.clientX, y: e.clientY };
  });
  for (const end of ["pointerup", "pointercancel"]) host.addEventListener(end, () => (from = null));
}

function showReplay(host: HTMLElement): ReplayView {
  let player: Player | null = null;
  let puzzle: ThreeObject | null = null;
  let draw = () => {};
  let stopped = false;
  let [setup, alg, timestamp] = ["", "", 0];
  let [spin, tip] = [0, 0];
  let shades: Shades = new Map();
  let paint: ReturnType<typeof shader> | null = null;
  const turnTo = (toSpin: number, toTip: number) => {
    [spin, tip] = [toSpin, toTip];
    puzzle?.quaternion.set(0, 0, 0, 1);
    puzzle?.rotateOnWorldAxis(CUBE_UP, spin);
    puzzle?.rotateOnWorldAxis(SCREEN_RIGHT, tip);
    draw();
  };
  freeDrag(host, (right, down) => {
    const upsideDown = Math.cos(LATITUDE + tip) < 0;
    turnTo(spin + (upsideDown ? -right : right), tip + down);
  });
  void import("cubing/twisty").then(async ({ TwistyPlayer }) => {
    if (stopped) return;
    const made = new TwistyPlayer({
      experimentalSetupAlg: setup,
      alg,
      ...PLAIN,
      ...FRONT_LEFT,
      experimentalDragInput: "none",
    }) as unknown as Player;
    made.timestamp = timestamp;
    player = made;
    host.append(made);
    try {
      puzzle = await made.experimentalCurrentThreeJSPuzzleObject();
      solidBody(puzzle);
      paint = shader(puzzle);
      paint(shades);
      const views = Array.from(await made.experimentalCurrentVantages());
      draw = () => views.forEach((view) => view.scheduleRender());
      draw();
    } catch {
      puzzle = null;
    }
  });
  return {
    load: (from, turns) => {
      [setup, alg] = [from, turns.join(" ")];
      if (player) Object.assign(player, { experimentalSetupAlg: setup, alg });
    },
    shade: (wanted) => {
      shades = wanted;
      paint?.(shades);
      draw();
    },
    at: (turn) => {
      timestamp = turn * QUARTER_TURN_MS;
      if (player) player.timestamp = timestamp;
    },
    turnBack: () => turnTo(0, 0),
    stop: () => {
      stopped = true;
      player?.remove();
    },
  };
}
