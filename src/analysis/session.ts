import type { AnalysisRecord, ReadStats } from "../storage/solveStore";
import type { PackedClip, Reading } from "../tracking/readings";
import type { Penalty } from "../stats/stats";
import type { Drill } from "../tracking/drill";
import type { Ending } from "../tracking/ending";
import type { Analysed } from "./analyse";

export type ReaderStatus = { kind: "starting" } | { kind: "ready" } | { kind: "broken"; reason: string };

export interface StoppedSolve {
  base: AnalysisRecord;
  stoppedAt: number;
}

type Waiting =
  | { for: "frames" }
  | { for: "reader" }
  | { for: "search"; ending: Ending | null }
  | { for: "save"; record: AnalysisRecord; failure: string | null };

export interface Fault {
  id: number;
  was: Penalty;
  ending: Exclude<Ending, "solved">;
}

export interface Tally {
  frames: number;
  read: number;
  seen: number;
  firstAt: number | null;
  lastAt: number | null;
  longestGapMs: number;
}

const NO_FRAMES: Tally = { frames: 0, read: 0, seen: 0, firstAt: null, lastAt: null, longestGapMs: 0 };

const counted = (tally: Tally, at: number): Tally => ({
  ...tally,
  frames: tally.frames + 1,
  firstAt: tally.firstAt ?? at,
  lastAt: at,
  longestGapMs: tally.lastAt === null ? tally.longestGapMs : Math.max(tally.longestGapMs, at - tally.lastAt),
});

const statsOf = (tally: Tally): ReadStats => ({
  seconds: tally.firstAt === null || tally.lastAt === null ? 0 : (tally.lastAt - tally.firstAt) / 1000,
  frames: tally.frames,
  read: tally.read,
  seen: tally.seen,
  longestGapMs: Math.round(tally.longestGapMs),
});

export type SessionStatus =
  | { status: "idle" }
  | { status: "reading"; drill: Drill | null; tally: Tally }
  | {
      status: "finishing";
      drill: Drill | null;
      solve: StoppedSolve;
      start: number;
      cut: number;
      tally: Tally;
      waiting: Waiting;
    }
  | { status: "done"; record: AnalysisRecord }
  | { status: "failed"; reason: string };

export interface SessionState {
  reader: ReaderStatus;
  clock: { offset: number; at: number } | null;
  drains: number;
  now: SessionStatus;
}

export type SessionEvent =
  | { type: "ready" }
  | { type: "broken"; reason: string }
  | { type: "arm"; scramble: string | null; drill: Drill | null }
  | { type: "cancel" }
  | { type: "frame"; at: number; arrivedAt: number }
  | { type: "stop"; solve: StoppedSolve }
  | { type: "waited"; id: number }
  | { type: "readings"; count: number; read: number }
  | { type: "finished" }
  | { type: "judged"; ending: Ending }
  | { type: "analysed"; result: Analysed }
  | { type: "saved"; id: number }
  | { type: "unsaved"; id: number; reason: string };

export type SessionEffect =
  | { type: "read" }
  | { type: "push" }
  | { type: "start search"; scramble: string; drill: Drill | null }
  | { type: "finish reading" }
  | { type: "finish search"; start: number; stop: number }
  | { type: "penalise"; fault: Fault }
  | { type: "wait"; ms: number; id: number }
  | { type: "save"; record: AnalysisRecord; clip: PackedClip | null; drill: Drill | null }
  | { type: "report"; reason: string };

export const STILL_STARTING = "The reader was still starting when the timer was armed, so this solve is not analysed.";
export const STILL_ANALYSING =
  "The last solve was still being analysed when the timer was armed, so this solve is not analysed.";
export const NO_SCRAMBLE = "There was no scramble when the timer was armed, so this solve is not analysed.";
export const READ_PAST_STOP_MS = 500;
export const FRAMES_AFTER_STOP_MS = READ_PAST_STOP_MS + 250;

export const initialSession: SessionState = {
  reader: { kind: "starting" },
  clock: null,
  drains: 0,
  now: { status: "idle" },
};

const handedOver = (now: SessionStatus) =>
  now.status === "finishing" && (now.waiting.for === "search" || now.waiting.for === "save");

export function readerFree({ reader, now }: SessionState): boolean {
  if (reader.kind !== "ready" || now.status === "reading") return false;
  return now.status !== "finishing" || handedOver(now);
}

type Out = { state: SessionState; effects: SessionEffect[] };

const fail = (state: SessionState, reason: string, report = true): Out => ({
  state: { ...state, now: { status: "failed", reason } },
  effects: report ? [{ type: "report", reason }] : [],
});

function arm(state: SessionState, scramble: string | null, drill: Drill | null): Out {
  if (state.now.status === "reading") return { state, effects: [] };
  if (state.now.status === "finishing") return { state, effects: [{ type: "report", reason: STILL_ANALYSING }] };
  if (state.reader.kind === "broken") return fail(state, state.reader.reason, false);
  if (state.reader.kind === "starting") return fail(state, STILL_STARTING);
  if (scramble === null) return fail(state, NO_SCRAMBLE);
  return {
    state: { ...state, now: { status: "reading", drill, tally: NO_FRAMES } },
    effects: [{ type: "start search", scramble, drill }],
  };
}

function stop(state: SessionState, solve: StoppedSolve): Out {
  if (state.now.status !== "reading") return { state, effects: [] };
  const { tally, drill } = state.now;
  const offset = state.clock?.offset ?? 0;
  const timed = {
    drill,
    solve,
    start: solve.stoppedAt - solve.base.ms - offset,
    cut: solve.stoppedAt - offset + READ_PAST_STOP_MS,
    tally,
  };
  if (tally.firstAt === null) {
    return {
      state: { ...state, now: { status: "finishing", ...timed, waiting: { for: "reader" } } },
      effects: [{ type: "finish reading" }],
    };
  }
  return {
    state: { ...state, now: { status: "finishing", ...timed, waiting: { for: "frames" } } },
    effects: [{ type: "wait", ms: FRAMES_AFTER_STOP_MS, id: solve.base.id }],
  };
}

function frame(state: SessionState, at: number, arrivedAt: number): Out {
  const { clock } = state;
  const sameClock = clock !== null && at >= clock.at;
  const offset = sameClock ? Math.min(clock.offset, arrivedAt - at) : arrivedAt - at;
  const timed = { ...state, clock: { offset, at } };
  const now = state.now;
  if (now.status === "reading") {
    return { state: { ...timed, now: { ...now, tally: counted(now.tally, at) } }, effects: [{ type: "read" }] };
  }
  if (now.status !== "finishing" || now.waiting.for !== "frames") return { state: timed, effects: [] };
  if (at <= now.cut)
    return { state: { ...timed, now: { ...now, tally: counted(now.tally, at) } }, effects: [{ type: "read" }] };
  return { state: { ...timed, now: { ...now, waiting: { for: "reader" } } }, effects: [{ type: "finish reading" }] };
}

function analysed(state: SessionState, result: Analysed): Out {
  const now = finishing(state, "search");
  if (!now) return { state, effects: [] };
  const { ending } = now.waiting;
  const read = {
    ...now.solve.base,
    ...(ending === null ? {} : { ending }),
    videoStart: now.tally.firstAt === null ? null : Math.round(now.tally.firstAt - now.start),
    read: statsOf(now.tally),
  };
  const failure = result.ok ? null : result.reason;
  const record: AnalysisRecord = result.ok
    ? { ...read, ...result.found, reason: null }
    : { ...read, outcome: "failed", reason: result.reason };
  return {
    state: { ...state, now: { ...now, waiting: { for: "save", record, failure } } },
    effects: [{ type: "save", record, clip: result.ok ? null : result.clip, drill: now.drill }],
  };
}

type Finishing<W extends Waiting["for"]> = Extract<SessionStatus, { status: "finishing" }> & {
  waiting: Extract<Waiting, { for: W }>;
};

function finishing<W extends Waiting["for"]>(state: SessionState, waiting: W, id?: number): Finishing<W> | null {
  const now = state.now;
  if (now.status !== "finishing" || now.waiting.for !== waiting) return null;
  return id === undefined || now.solve.base.id === id ? (now as Finishing<W>) : null;
}

export function step(state: SessionState, event: SessionEvent): Out {
  const stay = { state, effects: [] };
  switch (event.type) {
    case "ready":
      return state.reader.kind === "starting" ? { state: { ...state, reader: { kind: "ready" } }, effects: [] } : stay;
    case "broken": {
      if (state.reader.kind === "broken") return stay;
      const broken = { ...state, reader: { kind: "broken", reason: event.reason } as const };
      const { now } = state;
      if (now.status !== "reading" && now.status !== "finishing")
        return { state: broken, effects: [{ type: "report", reason: event.reason }] };
      const out = fail(broken, event.reason);
      if (now.status === "reading" || now.drill === null || now.waiting.for === "save") return out;
      const record: AnalysisRecord = { ...now.solve.base, outcome: "failed", reason: event.reason };
      return { ...out, effects: [...out.effects, { type: "save", record, clip: null, drill: now.drill }] };
    }
    case "arm":
      return arm(state, event.scramble, event.drill);
    case "cancel":
      if (state.now.status !== "reading") return stay;
      if (state.now.tally.firstAt === null) return { state: { ...state, now: { status: "idle" } }, effects: [] };
      return {
        state: { ...state, drains: state.drains + 1, now: { status: "idle" } },
        effects: [{ type: "finish reading" }],
      };
    case "frame":
      return frame(state, event.at, event.arrivedAt);
    case "stop":
      return stop(state, event.solve);
    case "waited": {
      const now = finishing(state, "frames", event.id);
      if (!now) return stay;
      return {
        state: { ...state, now: { ...now, waiting: { for: "reader" } } },
        effects: [{ type: "finish reading" }],
      };
    }
    case "readings": {
      const now = state.now;
      if (state.drains > 0 || (now.status !== "reading" && now.status !== "finishing")) return stay;
      if (handedOver(now)) return stay;
      const tally = { ...now.tally, read: now.tally.read + event.read, seen: now.tally.seen + event.count };
      return { state: { ...state, now: { ...now, tally } }, effects: [{ type: "push" }] };
    }
    case "finished": {
      if (state.drains > 0) return { state: { ...state, drains: state.drains - 1 }, effects: [] };
      const now = finishing(state, "reader");
      if (!now) return stay;
      return {
        state: { ...state, now: { ...now, waiting: { for: "search", ending: null } } },
        effects: [{ type: "finish search", start: now.start, stop: now.start + now.solve.base.ms }],
      };
    }
    case "judged": {
      const now = finishing(state, "search");
      const { ending } = event;
      if (!now) return stay;
      const kept: SessionState = { ...state, now: { ...now, waiting: { for: "search", ending } } };
      if (now.drill || ending === "solved" || (ending === "unsure" && now.tally.seen === 0))
        return { state: kept, effects: [] };
      const { id, penalty: was } = now.solve.base;
      return { state: kept, effects: [{ type: "penalise", fault: { id, was, ending } }] };
    }
    case "analysed":
      return analysed(state, event.result);
    case "saved": {
      const now = finishing(state, "save", event.id);
      if (!now) return stay;
      const { record, failure } = now.waiting;
      return failure === null
        ? { state: { ...state, now: { status: "done", record } }, effects: [] }
        : fail(state, failure, now.drill === null);
    }
    case "unsaved":
      if (!finishing(state, "save", event.id)) return stay;
      return fail(state, `The analysis could not be saved: ${event.reason}`);
  }
}

export interface SessionPorts<F> {
  read: (frame: F, at: number) => void;
  finishReading: () => void;
  startSearch: (scramble: string, drill: Drill | null) => void;
  push: (readings: Reading[]) => void;
  finishSearch: (start: number, stop: number) => void;
  penalise: (fault: Fault) => void;
  save: (record: AnalysisRecord, clip: PackedClip | null, drill: Drill | null) => Promise<void>;
  wait: (ms: number, then: () => void) => void;
  report: (reason: string) => void;
  changed?: (state: SessionState) => void;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function createSession<F>(ports: SessionPorts<F>) {
  let state = initialSession;
  const run = (event: SessionEvent, carried?: { frame?: F; at?: number; readings?: Reading[] }) => {
    const out = step(state, event);
    state = out.state;
    let taken = false;
    for (const effect of out.effects) {
      switch (effect.type) {
        case "read":
          taken = true;
          ports.read(carried!.frame!, carried!.at!);
          break;
        case "push":
          ports.push(carried!.readings!);
          break;
        case "start search":
          ports.startSearch(effect.scramble, effect.drill);
          break;
        case "finish reading":
          ports.finishReading();
          break;
        case "finish search":
          ports.finishSearch(effect.start, effect.stop);
          break;
        case "penalise":
          ports.penalise(effect.fault);
          break;
        case "wait":
          ports.wait(effect.ms, () => run({ type: "waited", id: effect.id }));
          break;
        case "save": {
          const { id } = effect.record;
          ports.save(effect.record, effect.clip, effect.drill).then(
            () => run({ type: "saved", id }),
            (error: unknown) => run({ type: "unsaved", id, reason: reason(error) }),
          );
          break;
        }
        case "report":
          ports.report(effect.reason);
          break;
      }
    }
    ports.changed?.(state);
    return taken;
  };
  return {
    get state() {
      return state;
    },
    ready: () => void run({ type: "ready" }),
    broken: (why: string) => void run({ type: "broken", reason: why }),
    arm: (scramble: string | null, drill: Drill | null = null) => void run({ type: "arm", scramble, drill }),
    cancel: () => void run({ type: "cancel" }),
    stop: (solve: StoppedSolve) => void run({ type: "stop", solve }),
    frame: (frame: F, at: number, arrivedAt: number) => run({ type: "frame", at, arrivedAt }, { frame, at }),
    readings: (readings: Reading[], read = readings.length) =>
      void run({ type: "readings", count: readings.length, read }, { readings }),
    finished: () => void run({ type: "finished" }),
    judged: (ending: Ending) => void run({ type: "judged", ending }),
    analysed: (result: Analysed) => void run({ type: "analysed", result }),
  };
}

export type Session<F> = ReturnType<typeof createSession<F>>;
