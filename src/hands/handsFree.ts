import { createCubeRest, UNKNOWN_CUBE, type CubeRest, type CubeSight } from "./cube";
import type { Wrist } from "./wrists";

export type HandsInput =
  { type: "wrists"; at: number; left: Wrist; right: Wrist } | ({ type: "cube" } & CubeSight) | { type: "release" };

export type HandsSignal =
  | { did: "ready" | "unready" | "lifted" | "returned" | "started" | "landing" | "resumed"; at: number }
  | { did: "stopped"; at: number; from: "wrists" | "cube" };

interface Rest {
  since: number;
  until: number;
}

interface Lifted {
  phase: "lifted";
  at: number;
  y: number;
  highSince: number | null;
  pickedUpAt: number | null;
  turns: number;
  back: Rest | null;
}

interface Solving {
  phase: "solving";
  startedAt: number;
  y: number;
  nearSince: number | null;
  awaySince: number | null;
  paused: "no" | "yes" | "over";
  shown: boolean;
  pausedAt: number;
  lowSince: number | null;
  seen: Ending;
}

interface Ending {
  restedSince: number | null;
  downAt: number | null;
  solvedLowSince: number | null;
  touched: boolean;
}

type Phase = { phase: "waiting" } | { phase: "ready"; y: number } | Lifted | Solving;

const NOTHING_SEEN: Ending = { restedSince: null, downAt: null, solvedLowSince: null, touched: false };

export const STILL_MS = 500;
export const CONFIRM_MS = 500;
const UNSTEADY_MS = 250;
const TWITCH_MS = 500;
const PICK_UP_MS = 1000;
const PUT_DOWN_MS = 300;
const NO_TURN_MS = 2000;
const TURNING = 0.8;
const TURNS = 3;
const LIFTED = 15;
const DESK_DEPTH = 130;
const LAND_EARLY_MS = 300;
const LAND_LATE_MS = 1000;
const UNSOLVED_HANDS_MS = 700;
const UNSOLVED_ALONE_MS = 3000;
const HANDS_AFTER_CUBE_MS = 64;
const HANDS_AFTER_LOW_MS = 80;
const NEAR_MS = 40;
const AWAY_MS = 100;
const PAUSE_MS = 1000;
const UNREAD_MS = 4000;
const NO_LANDING_MS = 3000;

export function createHandsFree(endsSolved = () => true) {
  const rest = createCubeRest();
  let now: Phase = { phase: "waiting" };
  let left: Wrist = { resting: false, since: -Infinity };
  let right: Wrist = { resting: false, since: -Infinity };
  let mustLeave = false;
  let cube: CubeRest = UNKNOWN_CUBE;
  let cubeAt = -Infinity;
  let unsteadySince: number | null = null;
  let lastRest: Rest | null = null;

  const steady = () =>
    cube.still !== null || (cube.y !== null && unsteadySince !== null && cubeAt - unsteadySince < UNSTEADY_MS);
  const onDesk = (y: number) => (cube.still && cube.still.y >= y - DESK_DEPTH ? cube.still : null);
  const bothRest = () => left.resting && right.resting;
  const restingSince = () => Math.max(left.since, right.since);

  const there = (wrist: Wrist) => wrist.resting || wrist.faded === true;
  const liftedAt = () => Math.min(...[left, right].filter((w) => !w.resting).map((w) => w.since));
  const wasResting = () => (bothRest() && !mustLeave ? { since: restingSince(), until: Infinity } : lastRest);
  const toLifted = (at: number, y: number): HandsSignal => {
    now = { phase: "lifted", at, y, highSince: null, pickedUpAt: null, turns: 0, back: null };
    lastRest = null;
    return { did: "lifted", at };
  };

  const unready = (at: number): HandsSignal[] => {
    now = { phase: "waiting" };
    return [{ did: "unready", at }];
  };

  const ready = (): HandsSignal[] => {
    const rested = wasResting();
    if (!rested || !cube.still || cube.solved) return [];
    const at = Math.max(rested.since, cube.movedAt ?? -Infinity) + STILL_MS;
    if (cubeAt < at || at > rested.until) return [];
    now = { phase: "ready", y: cube.still.y };
    return bothRest() ? [{ did: "ready", at }] : [{ did: "ready", at }, toLifted(rested.until, cube.still.y)];
  };

  const wristsSeen = (at: number, before: { since: number } | null): HandsSignal[] => {
    if (left.faded || right.faded) lastRest = null;
    else if (now.phase === "waiting" && before && !bothRest()) lastRest = { ...before, until: liftedAt() };
    if (bothRest() || (lastRest && at - lastRest.until > UNREAD_MS)) lastRest = null;
    if (!there(left) && !there(right)) mustLeave = false;
    if (now.phase === "ready" && (left.faded || right.faded)) return unready(at);
    if (now.phase === "ready" && !bothRest()) {
      return [toLifted(liftedAt(), now.y)];
    }
    const lost = at - cubeAt > UNREAD_MS;
    if (now.phase === "ready" && lost) return unready(at);
    if (now.phase !== "lifted") return [];
    if (lost) return unready(at);
    if (bothRest()) now.back = { since: restingSince(), until: Infinity };
    else if (before) now.back = left.faded || right.faded ? null : { ...before, until: liftedAt() };
    return [];
  };

  const cameBack = (state: Lifted, back: Rest, at: number): HandsSignal[] => {
    if (back.since - state.at >= TWITCH_MS) {
      if (back.until < Infinity) lastRest = back;
      return unready(at);
    }
    if (back.until < Infinity) {
      now = { ...state, at: back.until, back: null };
      return [];
    }
    now = { phase: "ready", y: state.y };
    return [{ did: "returned", at }];
  };

  const lifted = (state: Lifted, { at, turning }: CubeSight): HandsSignal[] => {
    if (at < state.at) return steady() ? [] : unready(at);
    const high = cube.y !== null && cube.y < state.y - LIFTED;
    const pickedUpAt = state.pickedUpAt ?? (high ? state.highSince : null);
    const turns = state.turns >= TURNS ? TURNS : pickedUpAt !== null && turning > TURNING ? state.turns + 1 : 0;
    now = { ...state, highSince: high ? (state.highSince ?? at) : null, pickedUpAt, turns };
    if (pickedUpAt === null) {
      if (state.back && cube.y !== null && !high && at >= state.back.since) return cameBack(state, state.back, at);
      return at - state.at > PICK_UP_MS ? unready(at) : [];
    }
    const down = onDesk(state.y);
    if (down && down.since > pickedUpAt && at - down.since >= PUT_DOWN_MS) return unready(at);
    const solvingNow = turns === TURNS || at - pickedUpAt >= NO_TURN_MS;
    const restedThen = [left, right].some((wrist) => wrist.resting && wrist.since <= at);
    if (!solvingNow || at - state.at < CONFIRM_MS || restedThen) return [];
    now = {
      phase: "solving",
      startedAt: state.at,
      y: state.y,
      nearSince: null,
      awaySince: null,
      paused: "no",
      shown: false,
      pausedAt: 0,
      lowSince: null,
      seen: NOTHING_SEEN,
    };
    return [{ did: "started", at: state.at }];
  };

  const cubeLow = ({ y, lowSince }: Solving, at: number) => {
    if (cube.y === null) return lowSince;
    return cube.y >= y - DESK_DEPTH ? (lowSince ?? at) : null;
  };

  const stop = (at: number, from: "wrists" | "cube"): HandsSignal[] => {
    now = { phase: "waiting" };
    mustLeave = true;
    return [{ did: "stopped", at, from }];
  };

  const restedAtEnd = ({ restedSince, downAt, solvedLowSince }: Ending): number | null => {
    if (restedSince === null) return null;
    return (downAt === null ? solvedLowSince !== null : restedSince >= downAt - LAND_EARLY_MS) ? restedSince : null;
  };

  const ended = ({ seen }: Solving): HandsSignal[] | null => {
    const rested = restedAtEnd(seen);
    if (rested !== null && (seen.solvedLowSince !== null || !endsSolved())) return stop(rested, "wrists");
    if (seen.solvedLowSince === null || !seen.touched) return null;
    const cameLow = seen.solvedLowSince + HANDS_AFTER_LOW_MS;
    return stop(seen.downAt === null ? cameLow : Math.min(cameLow, seen.downAt + HANDS_AFTER_CUBE_MS), "cube");
  };

  const waitedEnough = (pausedAt: number, at: number) => cubeAt - pausedAt > PAUSE_MS || at - pausedAt > UNREAD_MS;

  const landing = (state: Solving, at: number): HandsSignal[] => {
    const near = (wrist: Wrist) => wrist.resting || wrist.near === true;
    const nearSince = near(left) && near(right) ? (state.nearSince ?? at) : null;
    const down = onDesk(state.y);
    const sure = (down !== null && cube.doneSince !== null) || (left.near === true && right.near === true);
    const touching = nearSince !== null && at - nearSince >= NEAR_MS;
    const landed = down !== null || touching;
    const awaySince = landed || nearSince !== null ? null : (state.awaySince ?? at);
    const away = awaySince !== null && at - awaySince >= AWAY_MS;
    const seen = { ...state.seen, touched: state.seen.touched || touching };
    const next: Solving = { ...state, nearSince, awaySince, seen };
    const shownLanding: HandsSignal[] = [
      { did: "landing", at: down ? Math.min(at, Math.max(down.downAt, cube.turnedAt) + HANDS_AFTER_CUBE_MS) : at },
    ];
    now = next;
    if (state.paused === "no" && landed && at - state.startedAt >= NO_LANDING_MS) {
      next.paused = "yes";
      next.shown = sure;
      next.pausedAt = at;
      next.seen = {
        restedSince: bothRest() ? restingSince() : null,
        downAt: seen.downAt ?? down?.downAt ?? null,
        solvedLowSince: null,
        touched: touching,
      };
      return sure ? shownLanding : [];
    }
    if (state.paused === "yes" && !state.shown && landed && sure) {
      next.shown = true;
      return shownLanding;
    }
    const gone = away && cubeAt >= awaySince;
    if (state.paused === "yes" && (gone || (!down && waitedEnough(state.pausedAt, at)))) {
      const end = ended(next);
      if (end) return end;
      next.paused = away ? "no" : "over";
      next.seen = { ...NOTHING_SEEN, downAt: seen.downAt };
      return state.shown ? [{ did: "resumed", at }] : [];
    }
    if (state.paused === "over" && away) next.paused = "no";
    return [];
  };

  const solving = (state: Solving, at: number): HandsSignal[] => {
    const down = onDesk(state.y);
    const lowSince = cubeLow(state, at);
    const paused = state.paused === "yes";
    const holding = paused && at >= state.pausedAt && (state.awaySince ?? at) >= at;
    const done = cube.doneSince !== null;
    const turnedSince = (then: number | null) => down !== null && then !== null && cube.turnedAt > then;
    const { restedSince, solvedLowSince } = state.seen;
    const liesThere = lowSince !== null && cube.turnedAt <= (state.seen.downAt ?? -Infinity);
    const lowNow = holding && done && lowSince !== null ? Math.max(lowSince, cube.turnedAt) : null;
    const seen: Ending = {
      ...state.seen,
      restedSince: turnedSince(restedSince) ? null : restedSince,
      downAt: (paused || liesThere ? state.seen.downAt : null) ?? down?.downAt ?? null,
      solvedLowSince: turnedSince(solvedLowSince) || (down && !done) ? lowNow : (solvedLowSince ?? lowNow),
    };
    const rested = restedAtEnd(seen);
    const quiet = down ? at - Math.max(down.since, cube.turnedAt) : 0;
    const looksDone = !endsSolved() || done || seen.solvedLowSince !== null;
    const quietAndDone = Math.min(quiet, endsSolved() ? at - (cube.doneSince ?? at) : quiet);
    if (rested !== null && (looksDone || quiet >= UNSOLVED_HANDS_MS)) return stop(rested, "wrists");
    if (down && (quietAndDone >= LAND_LATE_MS || quiet >= UNSOLVED_ALONE_MS))
      return stop(Math.max(seen.downAt ?? down.downAt, cube.turnedAt) + HANDS_AFTER_CUBE_MS, "cube");
    return landing({ ...state, lowSince, seen }, at);
  };

  return {
    see(input: HandsInput): HandsSignal[] {
      if (input.type === "release") {
        now = { phase: "waiting" };
        lastRest = null;
        mustLeave = there(left) || there(right);
        return [];
      }
      if (input.type === "wrists") {
        const before = bothRest() && !mustLeave ? { since: restingSince() } : null;
        ({ left, right } = input);
        const said = wristsSeen(input.at, before);
        if (now.phase !== "solving") return said;
        const seen = bothRest() ? { ...now.seen, restedSince: restingSince() } : now.seen;
        return landing({ ...now, seen }, input.at);
      }
      cube = rest(input);
      cubeAt = input.at;
      unsteadySince = cube.still ? null : (unsteadySince ?? cubeAt);
      if (now.phase === "ready") return steady() ? [] : unready(input.at);
      if (now.phase === "lifted") return lifted(now, input);
      return now.phase === "solving" ? solving(now, input.at) : ready();
    },
    needsCube: () => now.phase !== "waiting" || wasResting() !== null,
    solving: () => now.phase === "solving",
    landing: () => now.phase === "solving" && now.paused === "yes",
  };
}

export type HandsFree = ReturnType<typeof createHandsFree>;
