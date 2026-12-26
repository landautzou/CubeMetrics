import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, type Face, type Move } from "../cube/moves";
import type { CaseKey, StepRecord } from "./cases";
import { stepReached, type TimedMove } from "./steps";

export interface Drill {
  key: CaseKey;
  step: "cross" | "pair 4" | "oll" | "pll";
  colour: Face;
}

const isRotation = ({ move }: TimedMove) => /^[xyz]/.test(move);

export function drillStep(
  drill: Drill,
  scramble: string,
  hold: readonly Move[],
  moves: readonly TimedMove[],
): StepRecord | null {
  const reached = stepReached(drill.colour, [drill.step]);
  let state = applyMoves(scrambleToFacelets(scramble), hold);
  const last = moves.findIndex(({ move }) => reached((state = applyMoves(state, [move]))));
  const first = moves.find((move) => !isRotation(move));
  if (last < 0 || first === undefined) return null;
  return { name: drill.step, start: 0, first: first.at, end: moves[last]!.at, case: drill.key, whole: null };
}
