export type PadSight = "hand" | "clear" | "unsure";

export interface HandSight {
  at: number;
  left: PadSight;
  right: PadSight;
}

export type HandState =
  | { phase: "away" }
  | { phase: "landing"; since: number; last: number }
  | { phase: "resting" }
  | { phase: "lifting"; since: number };

export interface HandEvent {
  type: "down" | "up";
  at: number;
}

const TOUCH_MS = 100;
const LONGEST_GAP_MS = 70;

export const initialHands: HandState = { phase: "away" };

export function step(state: HandState, { at, left, right }: HandSight): { state: HandState; event: HandEvent | null } {
  const both = left === "hand" && right === "hand";
  const lifted = left === "clear" || right === "clear";
  switch (state.phase) {
    case "away":
      return { state: both ? { phase: "landing", since: at, last: at } : state, event: null };
    case "landing":
      if (!both) return { state: initialHands, event: null };
      if (at - state.last > LONGEST_GAP_MS) return { state: { phase: "landing", since: at, last: at }, event: null };
      if (at - state.since < TOUCH_MS) return { state: { ...state, last: at }, event: null };
      return { state: { phase: "resting" }, event: { type: "down", at: state.since } };
    case "resting":
      return { state: lifted ? { phase: "lifting", since: at } : state, event: null };
    case "lifting":
      if (lifted) return { state: initialHands, event: { type: "up", at: state.since } };
      return { state: both ? { phase: "resting" } : state, event: null };
  }
}
