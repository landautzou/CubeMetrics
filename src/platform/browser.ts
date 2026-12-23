import type { SolveStore, Store } from "../storage/solveStore";
import { browserAnalysis, type AnalysisPlatform } from "./analysis";
import { browserSolveStore } from "./browserSolveStore";
import type { CubeView } from "../cube/view";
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
  play: () => void;
};

interface ThreeObject {
  material?: { color?: { getHex: () => number }; opacity: number; transparent: boolean; needsUpdate: boolean };
  traverse: (visit: (object: ThreeObject) => void) => void;
}

const TURN_TEMPO = 500 / MOVE_MS;
const SOLVER_EYES = { cameraLongitude: 0, cameraLatitude: 35 };
const MAX_BEHIND = 6;

const turnM2Upward = (alg: string) => alg.replace(/\bM2(?!')/g, "M2'");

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
  let pending: { setup: string; alg: string } | null = null;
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
      background: "none",
      controlPanel: "none",
      hintFacelets: "none",
      viewerLink: "none",
      ...SOLVER_EYES,
    }) as unknown as Player;
    player = made;
    setup = state();
    done = [];
    host.append(made);
    made.experimentalCurrentThreeJSPuzzleObject().then(solidBody, () => {});
    if (pending) {
      made.experimentalSetupAlg = pending.setup;
      made.alg = turnM2Upward(pending.alg);
      made.play();
    }
  });
  return {
    jump: (alg) => {
      pending = null;
      queue.clear();
      setup = alg;
      done = [];
      if (!player) return;
      player.experimentalSetupAlg = alg;
      player.alg = "";
    },
    turn: (move) => queue.push(move),
    play: (playSetup, alg) => {
      queue.clear();
      if (!player) pending = { setup: playSetup, alg };
      else {
        player.tempoScale = 1;
        player.experimentalSetupAlg = playSetup;
        player.alg = turnM2Upward(alg);
        player.play();
      }
    },
    stop: () => {
      stopped = true;
      queue.clear();
      player?.remove();
    },
  };
}
