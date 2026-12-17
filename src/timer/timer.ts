import type { Penalty } from "../stats/stats";

export type TimerState =
  | { phase: "idle" }
  /** Space is down in idle with inspection on; letting go starts inspection. */
  | { phase: "arming" }
  | ({ phase: "inspecting" } & Inspection)
  /** Space is down, waiting out the hold; carries inspection if it is running. */
  | { phase: "holding"; heldAt: number; inspection: Inspection | null }
  | { phase: "solving"; startedAt: number; penalty: Penalty };

interface Inspection {
  inspectionAt: number;
  dinged: boolean;
}

/**
 * "down"/"up" are the space bar; "escape" is the Escape key; "key" is any
 * other key going down. Only space starts things; any key stops a solve.
 * "blur" means the page lost focus, so a held space's release will not arrive.
 */
export type TimerEvent = { type: "down" | "up" | "tick" | "escape" | "key" | "blur"; at: number };

export type Effect = { type: "ding" } | { type: "finish"; ms: number; penalty: Penalty };

export interface TimerOptions {
  inspection: boolean;
}

export const HOLD_MS = 300;
export const INSPECTION_MS = 15_000;
export const DNF_AFTER_MS = 17_000;
export const DING_AT_MS = 10_000;

export const initialTimer: TimerState = { phase: "idle" };

function inspectionPenalty(elapsed: number): Penalty {
  if (elapsed >= DNF_AFTER_MS) return "DNF";
  return elapsed >= INSPECTION_MS ? "+2" : "OK";
}

const dingDue = (i: Inspection, at: number) => !i.dinged && at - i.inspectionAt >= DING_AT_MS;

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
      return {
        state: options.inspection ? { phase: "arming" } : { phase: "holding", heldAt: event.at, inspection: null },
        effects: [],
      };
    case "arming":
      if (event.type !== "up") return stay;
      return { state: { phase: "inspecting", inspectionAt: event.at, dinged: false }, effects: [] };
    case "inspecting": {
      if (event.type === "down") {
        const { inspectionAt, dinged } = state;
        return { state: { phase: "holding", heldAt: event.at, inspection: { inspectionAt, dinged } }, effects: [] };
      }
      if (event.type !== "tick" || !dingDue(state, event.at)) return stay;
      return { state: { ...state, dinged: true }, effects: [{ type: "ding" }] };
    }
    case "holding":
      if (event.type === "tick") {
        if (!state.inspection || !dingDue(state.inspection, event.at)) return stay;
        return { state: { ...state, inspection: { ...state.inspection, dinged: true } }, effects: [{ type: "ding" }] };
      }
      if (event.type !== "up") return stay;
      if (event.at - state.heldAt < HOLD_MS) {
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
      if (event.type === "up" || event.type === "tick") return stay;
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

function inspectionText(elapsed: number): string {
  if (elapsed >= DNF_AFTER_MS) return "DNF";
  if (elapsed >= INSPECTION_MS) return "+2";
  return String(Math.ceil((INSPECTION_MS - elapsed) / 1000));
}

export function view(state: TimerState, now: number): TimerView {
  switch (state.phase) {
    case "idle":
    case "arming":
      return { text: null, cue: "none" };
    case "inspecting":
      return { text: inspectionText(now - state.inspectionAt), cue: "none" };
    case "holding":
      return {
        text: state.inspection ? "solve" : null,
        cue: now - state.heldAt >= HOLD_MS ? "ready" : "holding",
      };
    case "solving":
      return { text: "solve", cue: "none" };
  }
}
