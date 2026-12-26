import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre } from "../cube/moves";
import { frame, ollPattern, pllPattern, slotPatterns } from "../tracking/cases";
import { F2L_CASES, OLL_CASES, PLL_CASES } from "../tracking/caseTable";
import { drillStep } from "../tracking/drill";
import { stepReached } from "../tracking/steps";
import { CASES, CROSS, caseFor, drillFor, setupFor, turnedOver } from "./cases";

const SOLVED = scrambleToFacelets("");
const numbers = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const seenAs = (facelets: string) => {
  const framed = frame(facelets, "U");
  const slot = slotPatterns(framed).find((pattern) => pattern !== null);
  if (slot) return `F2L ${F2L_CASES[slot]}`;
  const oll = OLL_CASES[ollPattern(framed)];
  return oll === undefined ? `PLL ${PLL_CASES[pllPattern(framed)]}` : `OLL ${oll}`;
};

describe("the trainer's cases", () => {
  it("has every PLL, OLL and F2L case once", () => {
    const count = (set: string) => new Set(CASES.filter((one) => one.set === set).map(({ key }) => key)).size;
    expect([count("PLL"), count("OLL"), count("F2L"), CASES.length]).toEqual([21, 57, 41, 119]);
  });

  it.each(CASES.map(({ key }) => key))("%s is pictured, set up and solved as the case it is named", (key) => {
    const one = caseFor(key)!;
    expect(seenAs(one.facelets)).toBe(key);
    for (let seed = 1; seed <= 3; seed++) {
      const setup = applyMoves(SOLVED, parseMoves(setupFor(one, numbers(seed * 977))));
      expect(recentre(setup)).toBe(setup);
      expect(seenAs(setup)).toBe(key);
      const reached = stepReached("D", [drillFor(key).step]);
      const solvedAfter = ["", "U", "U2", "U'"].some((turn) =>
        ["", "U", "U2", "U'"].some((last) =>
          reached(applyMoves(setup, parseMoves(`${turn} ${one.moves} ${key.startsWith("PLL") ? last : ""}`))),
        ),
      );
      expect(solvedAfter).toBe(true);
    }
  });

  it("says which step ends a try, with white at the bottom", () => {
    expect(["PLL T", "OLL 27", "F2L 4", CROSS].map((key) => drillFor(key).step)).toEqual([
      "pll",
      "oll",
      "pair 4",
      "cross",
    ]);
    expect(drillFor("PLL T").colour).toBe("U");
  });

  it("turns a scramble over, so the same cube is made with yellow on top or white on top", () => {
    const scramble = "R U2 F' L D B2 R'";
    expect(turnedOver(scramble)).toBe("L D2 F' R U B2 L'");
    expect(turnedOver(turnedOver(scramble))).toBe(scramble);
    const yellowUp = applyMoves(SOLVED, parseMoves(`z2 ${scramble}`));
    expect(recentre(yellowUp)).toBe(scrambleToFacelets(turnedOver(scramble)));
  });
});

describe("the step a try trains", () => {
  const timed = (moves: string) => parseMoves(moves).map((move, i) => ({ move, at: 400 + i * 100 }));
  const undone = "R U2 R' U' R U' R'";
  const drill = { ...drillFor("OLL 27"), colour: "D" as const };

  it("runs from the first turn to the move that reaches the step, not to a turn after it", () => {
    const step = drillStep(drill, undone, [], timed("y y' R U R' U R U2 R' U"));
    expect(step).toEqual({ name: "oll", start: 0, first: 600, end: 1200, case: "OLL 27", whole: null });
  });

  it("is not there when the try stopped early", () => {
    expect(drillStep(drill, undone, [], timed("R U R' U R U2"))).toBeNull();
    expect(drillStep(drill, undone, [], [])).toBeNull();
  });
});
