import type { SavedSolve } from "../storage/solveStore";

export function withScrambleMark(solve: SavedSolve, wrong: boolean): SavedSolve {
  const { wrongScramble: _, ...rest } = solve;
  return wrong ? { ...rest, wrongScramble: true } : rest;
}

export function withScramble(solve: SavedSolve, scramble: string): SavedSolve {
  const { firstScramble, ...rest } = withScrambleMark(solve, false);
  const first = firstScramble ?? solve.scramble;
  return scramble === first ? { ...rest, scramble } : { ...rest, scramble, firstScramble: first };
}
