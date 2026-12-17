import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App, type AppDeps } from "./app/App";
import "./app/app.css";

let audio: AudioContext | null = null;

/** A short two-tone beep, made on the fly so there is no sound file to ship. */
function ding() {
  audio ??= new AudioContext();
  const start = audio.currentTime;
  for (const [freq, offset] of [[880, 0], [1320, 0.12]] as const) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.25, start + offset);
    gain.gain.exponentialRampToValueAtTime(0.001, start + offset + 0.25);
    osc.connect(gain).connect(audio.destination);
    osc.start(start + offset);
    osc.stop(start + offset + 0.25);
  }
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
    return { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => void memory.set(k, v) };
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
  ding,
  download,
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App deps={deps} />
  </StrictMode>,
);
