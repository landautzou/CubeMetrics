import { createCubeRest, UNKNOWN_CUBE, type CubeRest, type CubeSight } from "./cube";
import type { Wrist } from "./wrists";

export type HandsInput =
  { type: "wrists"; at: number; left: Wrist; right: Wrist } | ({ type: "cube" } & CubeSight) | { type: "release" };

export type HandsSignal =
  | { did: "ready" | "unready" | "lifted" | "started"; at: number }
  | { did: "stopped"; at: number; from: "wrists" | "cube" };

interface Lifted {
  phase: "lifted";
  at: number;
  y: number;
  highSince: number | null;
  pickedUpAt: number | null;
  turns: number;
}

type Phase = { phase: "waiting" } | { phase: "ready"; y: number } | Lifted | { phase: "solving"; y: number };

export const STILL_MS = 500;
export const CONFIRM_MS = 500;
const PICK_UP_MS = 1000;
const NO_TURN_MS = 2000;
const TURNING = 0.8;
const TURNS = 3;
const LIFTED = 15;
const DESK_DEPTH = 130;
const LAND_EARLY_MS = 300;
const LAND_LATE_MS = 1000;
const HANDS_AFTER_CUBE_MS = 64;
const STALE_MS = 1000;
const LATE_MS = 1000;

export function createHandsFree() {
  const rest = createCubeRest();
  let now: Phase = { phase: "waiting" };
  let left: Wrist = { resting: false, since: -Infinity };
  let right: Wrist = { resting: false, since: -Infinity };
  let mustLeave = false;
  let cube: CubeRest = UNKNOWN_CUBE;
  let cubeAt = -Infinity;
  let lastRest: { since: number; until: number } | null = null;

  const bothRest = () => left.resting && right.resting;
  const restingSince = () => Math.max(left.since, right.since);

  const there = (wrist: Wrist) => wrist.resting || wrist.faded === true;
  const liftedAt = () => Math.min(...[left, right].filter((w) => !w.resting).map((w) => w.since));
  const wasResting = () => (bothRest() && !mustLeave ? { since: restingSince(), until: Infinity } : lastRest);
  const toLifted = (at: number, y: number): HandsSignal => {
    now = { phase: "lifted", at, y, highSince: null, pickedUpAt: null, turns: 0 };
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
    if (bothRest() || (lastRest && at - lastRest.until > LATE_MS)) lastRest = null;
    if (!there(left) && !there(right)) mustLeave = false;
    if (now.phase === "ready" && (left.faded || right.faded)) return unready(at);
    if (now.phase === "ready" && !bothRest()) {
      return [toLifted(liftedAt(), now.y)];
    }
    const lost = at - cubeAt > STALE_MS;
    if (now.phase === "ready" && lost) return unready(at);
    return now.phase === "lifted" && (lost || bothRest()) ? unready(at) : [];
  };

  const lifted = (state: Lifted, { at, turning }: CubeSight): HandsSignal[] => {
    if (at < state.at) return cube.still ? [] : unready(at);
    const high = cube.y !== null && cube.y < state.y - LIFTED;
    const pickedUpAt = state.pickedUpAt ?? (high ? state.highSince : null);
    const turns = state.turns >= TURNS ? TURNS : pickedUpAt !== null && turning > TURNING ? state.turns + 1 : 0;
    now = { ...state, highSince: high ? (state.highSince ?? at) : null, pickedUpAt, turns };
    if (pickedUpAt === null) return at - state.at > PICK_UP_MS ? unready(at) : [];
    if (cube.still && cube.still.since > pickedUpAt) return unready(at);
    const solvingNow = turns === TURNS || at - pickedUpAt >= NO_TURN_MS;
    if (!solvingNow || at - state.at < CONFIRM_MS || left.resting || right.resting) return [];
    now = { phase: "solving", y: state.y };
    return [{ did: "started", at: state.at }];
  };

  const solving = (y: number, at: number): HandsSignal[] => {
    if (!cube.still || cube.still.y < y - DESK_DEPTH) return [];
    const { downAt } = cube.still;
    const landed = bothRest() && restingSince() >= downAt - LAND_EARLY_MS;
    if (!landed && at - downAt < LAND_LATE_MS) return [];
    now = { phase: "waiting" };
    mustLeave = true;
    return landed
      ? [{ did: "stopped", at: restingSince(), from: "wrists" }]
      : [{ did: "stopped", at: downAt + HANDS_AFTER_CUBE_MS, from: "cube" }];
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
        return wristsSeen(input.at, before);
      }
      cube = rest(input);
      cubeAt = input.at;
      if (now.phase === "ready") return cube.still ? [] : unready(input.at);
      if (now.phase === "lifted") return lifted(now, input);
      return now.phase === "solving" ? solving(now.y, input.at) : ready();
    },
    needsCube: () => now.phase !== "waiting" || wasResting() !== null,
  };
}

export type HandsFree = ReturnType<typeof createHandsFree>;
