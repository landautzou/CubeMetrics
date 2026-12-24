import { crossIsDone, shortestCross } from "./crossSolver";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, FACE_ORDER, parseMoves, type Move } from "../cube/moves";

const TURNS = FACE_ORDER.flatMap((face): Move[] => [face, `${face}2`, `${face}'`]);

function scrambles(count: number): string[] {
  let seed = 7;
  const next = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
  return Array.from({ length: count }, () => Array.from({ length: 25 }, () => TURNS[next(TURNS.length)]).join(" "));
}

const solvedWithin = (state: string, turns: number): boolean =>
  crossIsDone(state) || (turns > 0 && TURNS.some((turn) => solvedWithin(applyMoves(state, [turn]), turns - 1)));

describe("the shortest cross", () => {
  it("solves every cross in eight turns or fewer", () => {
    for (const scramble of scrambles(300)) {
      const state = scrambleToFacelets(scramble);
      const moves = shortestCross(state);
      expect(crossIsDone(applyMoves(state, moves)), scramble).toBe(true);
      expect(moves.length).toBeLessThanOrEqual(8);
    }
  });

  it("is never longer than needed", () => {
    for (const moves of ["", "R", "R F2", "F' D R2", "L D2 B' R"]) {
      const state = applyMoves(scrambleToFacelets(""), parseMoves(moves));
      const found = shortestCross(state).length;
      if (found > 0) expect(solvedWithin(state, found - 1), moves).toBe(false);
      expect(found).toBeLessThanOrEqual(parseMoves(moves).length);
    }
  });

  it("solves the cross on the bottom of the cube as it is held", () => {
    const state = applyMoves(scrambleToFacelets("R2 F D' L B2 U R' F2"), parseMoves("x y'"));
    expect(crossIsDone(applyMoves(state, shortestCross(state)))).toBe(true);
  });

  it("does nothing to a cross that is done", () => {
    expect(shortestCross(scrambleToFacelets("U R U' R'"))).toEqual([]);
  });

  it("prefers turns that are easy to make among the shortest", () => {
    const state = applyMoves(scrambleToFacelets(""), parseMoves("R' L"));
    expect(shortestCross(state).join(" ")).not.toMatch(/B/);
  });
});
