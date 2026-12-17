import type { Penalty } from "../stats/stats";
import { formatSingle, type TimeFormat } from "../stats/format";

export type TimerState =
  | { phase: "idle" }
  /** Space is down in idle with inspection on key up; letting go starts inspection. */
  | { phase: "arming" }
  | ({ phase: "inspecting" } & Inspection)
  /** Space is down, waiting out the hold; carries inspection if it is running. */
  | { phase: "holding"; readyAt: number; inspection: Inspection | null }
  | { phase: "solving"; startedAt: number; penalty: Penalty };

interface Inspection {
  inspectionAt: number;
  /** The inspection voice alerts already given (8 s, then 12 s). */
  spoken: number;
}

/**
 * "down"/"up" are the space bar; "escape" is the Escape key; "key" is any
 * other key going down, `letter` saying whether it is A–Z. Only space starts
 * things. "blur" means the page lost focus, so a held space's release will not arrive.
 */
export type TimerEvent =
  | { type: "down" | "up" | "tick" | "escape" | "blur"; at: number }
  | { type: "key"; at: number; letter: boolean };

export type Effect = { type: "voice"; seconds: 8 | 12 } | { type: "finish"; ms: number; penalty: Penalty };

export interface TimerOptions {
  /** "Use WCA inspection": never, starting as space goes down, or as it comes back up. */
  inspection: "off" | "down" | "up";
  /** "Time to hold the space bar", in ms. */
  holdMs: number;
  /** "Stop/step timer by": any key, space or a letter, or space only. Escape always stops. */
  stopKey: "any" | "letters" | "space";
}

export const INSPECTION_MS = 15_000;
export const DNF_AFTER_MS = 17_000;
const VOICE_AT: readonly { ms: number; seconds: 8 | 12 }[] = [
  { ms: 8_000, seconds: 8 },
  { ms: 12_000, seconds: 12 },
];

export const initialTimer: TimerState = { phase: "idle" };

function inspectionPenalty(elapsed: number): Penalty {
  if (elapsed >= DNF_AFTER_MS) return "DNF";
  return elapsed >= INSPECTION_MS ? "+2" : "OK";
}

/** Alerts now due: only the latest one is spoken if a tick skipped past several. */
function voiceDue(i: Inspection, at: number): { spoken: number; effects: Effect[] } {
  const due = VOICE_AT.filter((v) => at - i.inspectionAt >= v.ms).length;
  if (due <= i.spoken) return { spoken: i.spoken, effects: [] };
  return { spoken: due, effects: [{ type: "voice", seconds: VOICE_AT[due - 1]!.seconds }] };
}

function stops(event: TimerEvent, stopKey: TimerOptions["stopKey"]): boolean {
  if (event.type === "down" || event.type === "escape") return true;
  if (event.type !== "key") return false;
  return stopKey === "any" || (stopKey === "letters" && event.letter);
}

export function step(state: TimerState, event: TimerEvent, options: TimerOptions): { state: TimerState; effects: Effect[] } {
  const stay = { state, effects: [] };
  if (event.type === "escape" && state.phase !== "solving") return { state: { phase: "idle" }, effects: [] };
  if (event.type === "blur") {
    if (state.phase === "arming") return { state: { phase: "idle" }, effects: [] };
    if (state.phase === "holding") {
      return { state: state.inspection ? { phase: "inspecting", ...state.inspection } : { phase: "idle" }, effects: [] };
    }
    return stay;
  }
  switch (state.phase) {
    case "idle":
      if (event.type !== "down") return stay;
      if (options.inspection === "down") return { state: { phase: "inspecting", inspectionAt: event.at, spoken: 0 }, effects: [] };
      if (options.inspection === "up") return { state: { phase: "arming" }, effects: [] };
      return { state: { phase: "holding", readyAt: event.at + options.holdMs, inspection: null }, effects: [] };
    case "arming":
      if (event.type !== "up") return stay;
      return { state: { phase: "inspecting", inspectionAt: event.at, spoken: 0 }, effects: [] };
    case "inspecting": {
      if (event.type === "down") {
        const { inspectionAt, spoken } = state;
        return { state: { phase: "holding", readyAt: event.at + options.holdMs, inspection: { inspectionAt, spoken } }, effects: [] };
      }
      if (event.type !== "tick") return stay;
      const { spoken, effects } = voiceDue(state, event.at);
      return effects.length ? { state: { ...state, spoken }, effects } : stay;
    }
    case "holding":
      if (event.type === "tick") {
        if (!state.inspection) return stay;
        const { spoken, effects } = voiceDue(state.inspection, event.at);
        return effects.length ? { state: { ...state, inspection: { ...state.inspection, spoken } }, effects } : stay;
      }
      if (event.type !== "up") return stay;
      if (event.at < state.readyAt) {
        return { state: state.inspection ? { phase: "inspecting", ...state.inspection } : { phase: "idle" }, effects: [] };
      }
      return {
        state: {
          phase: "solving",
          startedAt: event.at,
          penalty: state.inspection ? inspectionPenalty(event.at - state.inspection.inspectionAt) : "OK",
        },
        effects: [],
      };
    case "solving":
      if (!stops(event, options.stopKey)) return stay;
      return {
        state: { phase: "idle" },
        // Whole milliseconds, as cstimer stores them.
        effects: [{ type: "finish", ms: Math.round(event.at - state.startedAt), penalty: state.penalty }],
      };
  }
}

export interface TimerView {
  /** Text replacing the time display, or null to show the last result. */
  text: string | null;
  /** Hold feedback: "holding" until the hold is long enough, then "ready". */
  cue: "none" | "holding" | "ready";
}

export interface TimerDisplay {
  /** "Timer update is": Update (0.01 s), 0.1s, Seconds, Inspection only, None. */
  update: "u" | "c" | "s" | "i" | "n";
  format: TimeFormat;
}

function inspectionText(elapsed: number): string {
  if (elapsed >= DNF_AFTER_MS) return "DNF";
  if (elapsed >= INSPECTION_MS) return "+2";
  return String(Math.ceil((INSPECTION_MS - elapsed) / 1000));
}

function runningText(elapsed: number, display: TimerDisplay): string {
  const hundredths = formatSingle(elapsed, { ...display.format, milli: false });
  switch (display.update) {
    case "u":
      return formatSingle(elapsed, display.format);
    case "c":
      return hundredths.slice(0, -1);
    case "s":
      return hundredths.slice(0, -3);
    case "i":
    case "n":
      return "solve";
  }
}

export function view(state: TimerState, now: number, display: TimerDisplay): TimerView {
  switch (state.phase) {
    case "idle":
    case "arming":
      return { text: null, cue: "none" };
    case "inspecting":
      return { text: inspectionText(now - state.inspectionAt), cue: "none" };
    case "holding":
      return {
        text: state.inspection ? inspectionText(now - state.inspection.inspectionAt) : null,
        cue: now >= state.readyAt ? "ready" : "holding",
      };
    case "solving":
      return { text: runningText(now - state.startedAt, display), cue: "none" };
  }
}
