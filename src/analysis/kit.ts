import { parseAlgorithms, type Algorithms } from "./algorithms";
import { parseHabits, type Habits } from "./habits";

export type KitPart = "reader" | "detector" | "algorithms" | "habits";

export interface Timing {
  ms: number;
  frames: number;
}

export interface KitState {
  reader: boolean;
  detector: boolean;
  algorithms: Algorithms | null;
  habits: Habits | null;
  timing: Timing | null;
  site: readonly KitPart[];
}

export const KIT_PARTS: readonly { part: KitPart; label: string; accept: string }[] = [
  { part: "reader", label: "Reader model (.onnx)", accept: ".onnx" },
  { part: "detector", label: "Detector model (.onnx)", accept: ".onnx" },
  { part: "algorithms", label: "J Perm list (jperm.json)", accept: ".json,application/json" },
  { part: "habits", label: "Habits file (habits.json)", accept: ".json,application/json" },
];

export const EMPTY_KIT: KitState = {
  reader: false,
  detector: false,
  algorithms: null,
  habits: null,
  timing: null,
  site: [],
};

export const SITE_PARTS = ["reader", "detector", "habits"] as const;
export type SitePart = (typeof SITE_PARTS)[number];

export const kitReady = (kit: KitState) => kit.reader && kit.detector && kit.habits !== null;

const WANTED = {
  habits: "a habits file. Write one with: node clips/training/labels.mjs habits clips/readings/trained",
  algorithms: "a J Perm list. Fetch one with: node tools/algorithms/fetch-jperm.mjs",
};

type Checked<T> = { ok: true; value: T } | { ok: false; problem: string };

export function checkJson(part: "habits", text: string): Checked<Habits>;
export function checkJson(part: "algorithms", text: string): Checked<Algorithms>;
export function checkJson(part: "habits" | "algorithms", text: string): Checked<Habits | Algorithms> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    raw = undefined;
  }
  const value = part === "habits" ? parseHabits(raw) : parseAlgorithms(raw);
  return value ? { ok: true, value } : { ok: false, problem: `That file is not ${WANTED[part]}` };
}

export function parseTiming(raw: unknown): Timing | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { ms, frames } = raw as Record<string, unknown>;
  if (typeof ms !== "number" || !Number.isFinite(ms) || !Number.isInteger(frames) || (frames as number) < 1)
    return null;
  return { ms, frames: frames as number };
}

const FRAME_MS = 1000 / 60;

export function timingVerdict({ ms, frames }: Timing): { keepsUp: boolean; text: string } {
  const lasts = frames * FRAME_MS;
  const read = `The reader read ${frames} frames in ${Math.round(ms)} ms; they last ${Math.round(lasts)} ms at 60 fps`;
  if (ms <= lasts) return { keepsUp: true, text: `${read}, so it keeps up.` };
  return {
    keepsUp: false,
    text: `${read}, so it cannot keep up. In Windows Settings, System, Display, Graphics, set this browser to High performance, restart the browser and time it again.`,
  };
}
