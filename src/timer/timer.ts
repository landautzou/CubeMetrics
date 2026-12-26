import type { Penalty } from "../stats/stats";
import { formatSingle, type TimeFormat } from "../stats/format";

export type TimerState =
  | { phase: "idle" }
  | { phase: "arming" }
  | ({ phase: "inspecting" } & Inspection)
  | { phase: "holding"; readyAt: number; inspection: Inspection | null; hands?: "resting" | "lifted" }
  | {
      phase: "solving";
      startedAt: number;
      penalty: Penalty;
      inspectionMs: number | null;
      hands?: true;
      pausedAt?: number;
    };

interface Inspection {
  inspectionAt: number;
  spoken: number;
}

type HandsDid = "ready" | "unready" | "lifted" | "returned" | "started" | "landing" | "resumed" | "stopped";

export type TimerEvent =
  | { type: "down" | "up" | "tick" | "escape" | "blur"; at: number }
  | { type: "key"; at: number; letter: boolean }
  | { type: "hands"; at: number; did: HandsDid };

export type Effect =
  { type: "voice"; seconds: 8 | 12 } | { type: "finish"; ms: number; penalty: Penalty; inspectionMs: number | null };

export interface TimerOptions {
  inspection: "off" | "down" | "up";
  holdMs: number;
  stopKey: "any" | "letters" | "space";
}

const INSPECTION_MS = 15_000;
const DNF_AFTER_MS = 17_000;
const VOICE_AT: readonly { ms: number; seconds: 8 | 12 }[] = [
  { ms: 8_000, seconds: 8 },
  { ms: 12_000, seconds: 12 },
];

export const initialTimer: TimerState = { phase: "idle" };

function inspectionPenalty(elapsed: number): Penalty {
  if (elapsed >= DNF_AFTER_MS) return "DNF";
  return elapsed >= INSPECTION_MS ? "+2" : "OK";
}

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

type Out = { state: TimerState; effects: Effect[] };
type Holding = Extract<TimerState, { phase: "holding" }>;

const letGo = ({ inspection }: Holding): Out => ({
  state: inspection ? { phase: "inspecting", ...inspection } : initialTimer,
  effects: [],
});

function begin({ inspection, hands }: Holding, at: number): Out {
  const inspectionMs = inspection ? at - inspection.inspectionAt : null;
  return {
    state: {
      phase: "solving",
      startedAt: at,
      penalty: inspectionMs === null ? "OK" : inspectionPenalty(inspectionMs),
      inspectionMs,
      ...(hands ? { hands: true } : {}),
    },
    effects: [],
  };
}

function finish(state: Extract<TimerState, { phase: "solving" }>, at: number): Out {
  const { startedAt, penalty, inspectionMs } = state;
  return { state: initialTimer, effects: [{ type: "finish", ms: Math.round(at - startedAt), penalty, inspectionMs }] };
}

function handsStep(
  state: TimerState,
  { at, did }: Extract<TimerEvent, { type: "hands" }>,
  inspection: TimerOptions["inspection"],
): Out {
  const to = (next: TimerState): Out => ({ state: next, effects: [] });
  if (state.phase === "idle" && did === "ready") {
    if (inspection === "down") return to({ phase: "inspecting", inspectionAt: at, spoken: 0 });
    if (inspection === "up") return to({ phase: "arming" });
    return to({ phase: "holding", readyAt: at, inspection: null, hands: "resting" });
  }
  if (state.phase === "arming" && did === "unready") return to(initialTimer);
  if (state.phase === "arming" && did === "started") return to({ phase: "inspecting", inspectionAt: at, spoken: 0 });
  if (state.phase === "inspecting" && did === "ready") {
    const { inspectionAt, spoken } = state;
    return to({ phase: "holding", readyAt: at, inspection: { inspectionAt, spoken }, hands: "resting" });
  }
  if (state.phase === "holding" && state.hands) {
    if (did === "lifted") return to({ ...state, hands: "lifted" });
    if (did === "returned") return to({ ...state, hands: "resting" });
    if (did === "unready") return letGo(state);
    if (did === "started") return begin(state, at);
  }
  if (state.phase === "solving" && state.hands) {
    if (did === "stopped") return finish(state, at);
    if (did === "landing") return to({ ...state, pausedAt: at });
    if (did === "resumed") {
      const { pausedAt: _, ...running } = state;
      return to(running);
    }
  }
  return to(state);
}

export function step(state: TimerState, event: TimerEvent, options: TimerOptions): Out {
  const stay = { state, effects: [] };
  if (event.type === "hands") return handsStep(state, event, options.inspection);
  if (event.type === "escape" && state.phase === "holding" && state.hands) return letGo(state);
  if (event.type === "escape" && state.phase !== "solving") return { state: { phase: "idle" }, effects: [] };
  if (event.type === "blur") {
    if (state.phase === "arming") return { state: { phase: "idle" }, effects: [] };
    return state.phase === "holding" ? letGo(state) : stay;
  }
  switch (state.phase) {
    case "idle":
      if (event.type !== "down") return stay;
      if (options.inspection === "down")
        return { state: { phase: "inspecting", inspectionAt: event.at, spoken: 0 }, effects: [] };
      if (options.inspection === "up") return { state: { phase: "arming" }, effects: [] };
      return { state: { phase: "holding", readyAt: event.at + options.holdMs, inspection: null }, effects: [] };
    case "arming":
      if (event.type !== "up") return stay;
      return { state: { phase: "inspecting", inspectionAt: event.at, spoken: 0 }, effects: [] };
    case "inspecting": {
      if (event.type === "down") {
        const { inspectionAt, spoken } = state;
        return {
          state: { phase: "holding", readyAt: event.at + options.holdMs, inspection: { inspectionAt, spoken } },
          effects: [],
        };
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
      if (event.type === "down" && state.hands) {
        const { inspection } = state;
        return { state: { phase: "holding", readyAt: event.at + options.holdMs, inspection }, effects: [] };
      }
      if (event.type !== "up" || state.hands) return stay;
      return event.at < state.readyAt ? letGo(state) : begin(state, event.at);
    case "solving":
      return stops(event, options.stopKey) ? finish(state, event.at) : stay;
  }
}

interface TimerView {
  text: string | null;
  cue: "none" | "holding" | "ready";
}

interface TimerDisplay {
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
        text: state.inspection ? inspectionText(now - state.inspection.inspectionAt) : formatSingle(0, display.format),
        cue: state.hands === "lifted" ? "none" : now >= state.readyAt ? "ready" : "holding",
      };
    case "solving":
      return { text: runningText((state.pausedAt ?? now) - state.startedAt, display), cue: "none" };
  }
}
