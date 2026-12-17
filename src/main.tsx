import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App, type AppDeps } from "./app/App";
import "./app/app.css";

/** Female voice names Windows and Chrome ship; anything else counts as male. */
const FEMALE = /zira|aria|jenny|hazel|susan|eva|female|samantha|victoria|karen|moira|tessa|libby|sonia|michelle/i;

// Browsers load their voice list late; ask early and keep it current, so the
// first alert can already use the chosen voice.
let voices: SpeechSynthesisVoice[] = [];
if ("speechSynthesis" in window) {
  const load = () => (voices = speechSynthesis.getVoices());
  load();
  speechSynthesis.addEventListener("voiceschanged", load);
}

/** The inspection alerts, spoken by the browser's speech engine in an English voice. */
function speak(text: string, voice: "male" | "female", volume: number) {
  if (!("speechSynthesis" in window)) return;
  const english = (voices.length ? voices : speechSynthesis.getVoices()).filter((v) => v.lang.startsWith("en"));
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = english.find((v) => FEMALE.test(v.name) === (voice === "female")) ?? english[0] ?? null;
  utterance.volume = volume / 100;
  speechSynthesis.cancel();
  speechSynthesis.speak(utterance);
}

function toggleFullscreen() {
  // Refused (e.g. not allowed in this frame): stay as we are.
  const done = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  done.catch(() => {});
}

function download(filename: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  // Firefox and Safari want the link in the page, and need the URL alive
  // until the download has started.
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** localStorage throws on access when storage is disabled; fall back to memory. */
function browserStorage(): AppDeps["storage"] {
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

const deps: AppDeps = {
  now: () => performance.now(),
  // Loaded lazily so cubing.js sits in its own chunk. Its scramble worker
  // imports that chunk; if cubing.js shared the entry chunk, the worker would
  // also run this file's startup code and crash.
  nextScramble: async () => {
    const { randomScrambleForEvent } = await import("cubing/scramble");
    return (await randomScrambleForEvent("333")).toString();
  },
  storage: browserStorage(),
  speak,
  download,
  clipboard: (text) => navigator.clipboard.writeText(text),
  openUrl: (url) => void window.open(url, "_blank", "noopener"),
  confirm: (message) => window.confirm(message),
  toggleFullscreen,
  today: () => new Date(),
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App deps={deps} />
  </StrictMode>,
);
