import type { SolveStore, Store } from "../storage/solveStore";
import { browserAnalysis, type AnalysisPlatform } from "./analysis";
import { browserSolveStore } from "./browserSolveStore";
import type { CubeView, ReplayView } from "../cube/view";
import { MOVE_MS, createTurnQueue } from "../cube/turnQueue";

export type { Store, AnalysisPlatform };

export interface Recording {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

type VoiceKind = "male" | "female";

export interface Platform {
  now: () => number;
  today: () => Date;
  nextScramble: () => Promise<string>;
  storage: Store;
  solveStore: SolveStore;
  record: (stream: MediaStream) => Recording;
  speak: (text: string, voice: VoiceKind, volume: number) => void;
  download: (filename: string, content: string | Blob) => void;
  clipboard: (text: string) => Promise<void>;
  openUrl: (url: string) => void;
  confirm: (message: string) => boolean;
  toggleFullscreen: () => void;
  openCamera: () => Promise<MediaStream>;
  openVideoFile: (file: File) => { url: string; release: () => void };
  showCube: (host: HTMLElement) => CubeView;
  showReplay: (host: HTMLElement) => ReplayView;
  analysis?: AnalysisPlatform;
}

export function createBrowserPlatform(): Platform {
  return {
    now: () => performance.now(),
    today: () => new Date(),
    nextScramble,
    storage: browserStorage(),
    solveStore: browserSolveStore(),
    record,
    speak: createSpeaker(),
    download,
    clipboard: (text) => navigator.clipboard.writeText(text),
    openUrl: (url) => void window.open(url, "_blank", "noopener"),
    confirm: (message) => window.confirm(message),
    toggleFullscreen,
    openCamera,
    openVideoFile,
    showCube,
    showReplay,
    analysis: browserAnalysis(),
  };
}

async function nextScramble(): Promise<string> {
  const { randomScrambleForEvent } = await import("cubing/scramble");
  return (await randomScrambleForEvent("333")).toString();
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

const CAMERA_REQUEST: MediaStreamConstraints = {
  audio: false,
  video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
};

async function openCamera(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia(CAMERA_REQUEST);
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
  tempoScale: number;
  experimentalAddMove: (move: string, options: { cancel: boolean }) => void;
  experimentalCurrentThreeJSPuzzleObject: () => Promise<ThreeObject>;
  experimentalCurrentVantages: () => Promise<Iterable<{ scheduleRender: () => void }>>;
  timestamp: number;
};

interface ThreeObject {
  quaternion: { set: (x: number, y: number, z: number, w: number) => void };
  rotateOnWorldAxis: (axis: { x: number; y: number; z: number }, angle: number) => void;
  material?: { color?: { getHex: () => number }; opacity: number; transparent: boolean; needsUpdate: boolean };
  traverse: (visit: (object: ThreeObject) => void) => void;
}

const TURN_TEMPO = 500 / MOVE_MS;
const SOLVER_EYES = { cameraLongitude: 0, cameraLatitude: 35 };
const MAX_BEHIND = 6;
const PLAIN = {
  background: "none",
  controlPanel: "none",
  hintFacelets: "none",
  viewerLink: "none",
} as const;

const FRONT_LEFT = { cameraLongitude: -27, cameraLatitude: 30 };
const radians = (degrees: number) => (degrees * Math.PI) / 180;
const [LONGITUDE, LATITUDE] = [radians(FRONT_LEFT.cameraLongitude), radians(FRONT_LEFT.cameraLatitude)];
const SCREEN_RIGHT = { x: Math.cos(LONGITUDE), y: 0, z: -Math.sin(LONGITUDE) };
const SCREEN_UP = {
  x: -Math.sin(LATITUDE) * Math.sin(LONGITUDE),
  y: Math.cos(LATITUDE),
  z: -Math.sin(LATITUDE) * Math.cos(LONGITUDE),
};
const RADIANS_PER_PX = 0.01;
const QUARTER_TURN_MS = 1000;

const turnM2Upward = (move: string) => (move === "M2" ? "M2'" : move);

function solidBody(puzzle: ThreeObject) {
  puzzle.traverse(({ material }) => {
    if (material?.color?.getHex() !== 0 || material.opacity >= 1) return;
    material.opacity = 1;
    material.transparent = false;
    material.needsUpdate = true;
  });
}

function showCube(host: HTMLElement): CubeView {
  let player: Player | null = null;
  let stopped = false;
  let setup = "";
  let done: string[] = [];
  const state = () => [setup, ...done].filter(Boolean).join(" ");
  const queue = createTurnQueue({
    apply: (move) => {
      done.push(move);
      if (!player) return;
      player.tempoScale = TURN_TEMPO;
      player.experimentalAddMove(turnM2Upward(move), { cancel: false });
    },
    skip: (moves) => {
      done.push(...moves);
      setup = state();
      done = [];
      if (!player) return;
      player.experimentalSetupAlg = setup;
      player.alg = "";
    },
    wait: (ms, then) => {
      const timer = setTimeout(then, ms);
      return () => clearTimeout(timer);
    },
    maxBehind: MAX_BEHIND,
  });
  void import("cubing/twisty").then(({ TwistyPlayer }) => {
    if (stopped) return;
    const made = new TwistyPlayer({
      experimentalSetupAlg: state(),
      alg: "",
      ...PLAIN,
      ...SOLVER_EYES,
    }) as unknown as Player;
    player = made;
    setup = state();
    done = [];
    host.append(made);
    made.experimentalCurrentThreeJSPuzzleObject().then(solidBody, () => {});
  });
  return {
    jump: (alg) => {
      queue.clear();
      setup = alg;
      done = [];
      if (!player) return;
      player.experimentalSetupAlg = alg;
      player.alg = "";
    },
    turn: (move) => queue.push(move),
    stop: () => {
      stopped = true;
      queue.clear();
      player?.remove();
    },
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
  freeDrag(host, (right, down) => {
    puzzle?.rotateOnWorldAxis(SCREEN_UP, right);
    puzzle?.rotateOnWorldAxis(SCREEN_RIGHT, down);
    draw();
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
    at: (turn) => {
      timestamp = turn * QUARTER_TURN_MS;
      if (player) player.timestamp = timestamp;
    },
    turnBack: () => {
      puzzle?.quaternion.set(0, 0, 0, 1);
      draw();
    },
    stop: () => {
      stopped = true;
      player?.remove();
    },
  };
}
