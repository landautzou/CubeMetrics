import type { SolveStore, Store } from "../storage/solveStore";
import { browserAnalysis, type AnalysisPlatform } from "./analysis";
import { browserSolveStore } from "./browserSolveStore";

export type { Store, AnalysisPlatform };

export interface Recording {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

type VoiceKind = "male" | "female";

export interface CubeAnimation {
  setup: string;
  alg: string;
  anchor: "start" | "end";
}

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
  showCube: (host: HTMLElement, cube: CubeAnimation) => () => void;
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

const RECORDING_TYPES = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"];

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

function showCube(host: HTMLElement, cube: CubeAnimation): () => void {
  let player: HTMLElement | null = null;
  let stopped = false;
  void import("cubing/twisty").then(({ TwistyPlayer }) => {
    if (stopped) return;
    player = new TwistyPlayer({
      experimentalSetupAlg: cube.setup,
      alg: cube.alg,
      experimentalSetupAnchor: cube.anchor,
      experimentalStickering: "full",
      background: "none",
      controlPanel: "bottom-row",
      hintFacelets: "none",
      viewerLink: "none",
    });
    host.append(player);
  });
  return () => {
    stopped = true;
    player?.remove();
  };
}
