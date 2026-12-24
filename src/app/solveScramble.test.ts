import type { SavedSolve } from "../storage/solveStore";
import { withScramble } from "./solveScramble";

const solve: SavedSolve = { id: 1, ms: 9_000, penalty: "OK", scramble: "R U", date: 1, wrongScramble: true };

describe("withScramble", () => {
  it("keeps the first scramble through every edit, and drops the wrong scramble mark", () => {
    const once = withScramble(solve, "R U2");
    expect(once).toEqual({ id: 1, ms: 9_000, penalty: "OK", date: 1, scramble: "R U2", firstScramble: "R U" });
    expect(withScramble(once, "R U'")).toMatchObject({ scramble: "R U'", firstScramble: "R U" });
  });

  it("is no longer edited once the first scramble is back", () => {
    expect(withScramble(withScramble(solve, "R U2"), "R U")).not.toHaveProperty("firstScramble");
  });
});
