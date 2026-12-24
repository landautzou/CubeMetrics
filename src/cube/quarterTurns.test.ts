import { quarterTurns } from "./quarterTurns";
import { applyMoves, parseMoves } from "./moves";
import { scrambleToFacelets } from "./cube";

describe("quarterTurns", () => {
  it("makes a double turn as two quarter turns, M2 as two upward ones", () => {
    expect(["R", "U'", "U2", "R2'", "y2", "M2", "M'"].map((move) => quarterTurns(move).join(" "))).toEqual([
      "R",
      "U'",
      "U U",
      "R' R'",
      "y y",
      "M' M'",
      "M'",
    ]);
  });

  it("leaves the cube where the double turn does", () => {
    const solved = scrambleToFacelets("");
    for (const move of ["U2", "R2'", "M2", "x2"])
      expect(applyMoves(solved, parseMoves(quarterTurns(move).join(" ")))).toBe(applyMoves(solved, parseMoves(move)));
  });
});
