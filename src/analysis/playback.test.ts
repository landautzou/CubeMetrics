import { betterRun, betterTimeline, crossRun, slotCount, startOf, turnsMade, yoursTimeline } from "./playback";
import { applyMoves, parseMoves } from "../cube/moves";
import { scrambleToFacelets } from "../cube/cube";

const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const SUNE = "R U R' U R U2 R'";
const inverse = (alg: string) =>
  alg
    .split(" ")
    .reverse()
    .map((move) => (move.endsWith("2") ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`))
    .join(" ");
const end = (start: string, moves: readonly string[]) =>
  applyMoves(scrambleToFacelets(""), parseMoves([start, ...moves].join(" ")));

describe("betterRun", () => {
  it("plays the algorithm from where the cube was, when it solves the step as held", () => {
    expect(betterRun({ colour: "D", name: "pll", alg: T, start: inverse(T) })).toEqual({
      start: inverse(T),
      moves: T.split(" "),
    });
  });

  it("turns the top layer and the cube first when the algorithm needs it", () => {
    const start = `${inverse(SUNE)} U' y'`;
    const run = betterRun({ colour: "D", name: "oll", alg: SUNE, start });
    expect(run.start).toBe(start);
    expect(run.moves.slice(-7)).toEqual(SUNE.split(" "));
    expect(run.moves.length).toBeLessThanOrEqual(9);
    expect(end(start, run.moves).slice(0, 9)).toBe("U".repeat(9));
  });

  it("ends a PLL solved, with the last turn of the top layer", () => {
    const run = betterRun({ colour: "D", name: "pll", alg: T, start: `U ${inverse(T)}` });
    expect(run.moves).toEqual([...T.split(" "), "U'"]);
  });

  it("brings the last layer to the top when the cube is held another way up", () => {
    const run = betterRun({ colour: "U", name: "pll", alg: T, start: `x2 ${inverse(T)} x2` });
    expect(run.moves).toEqual(["x2", ...T.split(" ")]);
  });

  it("solves the next pair and leaves the others alone", () => {
    const run = betterRun({ colour: "D", name: "pair 4", alg: "U R U' R'", start: `${inverse("U R U' R'")} y2` });
    expect(run.moves).toEqual(["y2", ..."U R U' R'".split(" ")]);
  });

  it("shows the case on its own when no way of holding the cube makes the algorithm fit", () => {
    expect(betterRun({ colour: "D", name: "oll", alg: SUNE, start: "R2 F2 D" })).toEqual({
      start: inverse(SUNE),
      moves: SUNE.split(" "),
    });
    expect(betterRun({ colour: "U", name: "oll", alg: SUNE, start: "R2 F2 D" }).start).toBe(`x2 ${inverse(SUNE)}`);
    expect(betterRun({ colour: null, name: "oll", alg: SUNE, start: inverse(SUNE) }).start).toBe(inverse(SUNE));
  });
});

describe("betterRun from a scramble that cannot be read", () => {
  it("shows the case on its own", () => {
    const run = betterRun({ colour: "D", name: "pll", alg: T, start: "not a scramble" });
    expect(run.moves).toEqual(T.split(" "));
    expect(run.start.endsWith(inverse(T))).toBe(true);
  });
});

describe("a better cross", () => {
  const bottom = (state: string) => [28, 30, 32, 34].map((place) => state[place] === state[31]);

  it("starts from the solve's own scramble, turns the cross colour down and takes eight turns or fewer", () => {
    for (const [colour, hold] of [
      ["D", ""],
      ["U", "x2"],
      ["U", ""],
      ["F", "y"],
    ] as const) {
      const start = `R2 F D' L B2 U R' F2 L2 D ${hold}`.trim();
      const run = crossRun(colour, start)!;
      expect(run.start).toBe(start);
      expect(run.moves.filter((move) => !/^[xyz]/.test(move)).length).toBeLessThanOrEqual(8);
      const end = applyMoves(scrambleToFacelets(""), parseMoves(`${start} ${run.moves.join(" ")}`));
      expect(end[31]).toBe(colour);
      expect(bottom(end)).toEqual([true, true, true, true]);
    }
  });

  it("has nothing to show for a cross that is done or a scramble that cannot be read", () => {
    expect(crossRun("D", "U R U' R'")).toBeNull();
    expect(crossRun("D", "not a scramble")).toBeNull();
  });
});

describe("the pace of Better", () => {
  it("gives each turn its own slot, and a double turn more time than one turn but less than two", () => {
    const line = betterTimeline(["R", "U2", "R'"], 5);
    expect(line.turns).toEqual(["R", "U", "U", "R'"]);
    expect([0, 0.5, 1, 1.6, 2.3, 2.4, 3.4].map((slots) => Math.floor(turnsMade(line, slots)))).toEqual([
      0, 1, 1, 2, 3, 3, 4,
    ]);
    expect(slotCount(["R", "U2", "R'"])).toBeCloseTo(3.4);
  });

  it("never turns so slowly that a turn cannot be followed", () => {
    expect(turnsMade(betterTimeline(["R"], 1), 0.2)).toBeCloseTo(1);
    expect(turnsMade(betterTimeline(["R"], 5), 0.2)).toBeLessThan(1);
  });
});

describe("the pace of Yours", () => {
  const moves = [
    { move: "R", at: 1000 },
    { move: "U2", at: 2000 },
    { move: "R'", at: 2100 },
  ];
  const line = yoursTimeline({ moves });

  it("finishes each turn by its recorded time, a double turn as two quarter turns", () => {
    expect([0, 850, 1000, 1700, 2000, 2100].map((at) => turnsMade(line, at))).toEqual([0, 0, 1, 1, 3, 4]);
    expect(turnsMade(line, 880)).toBeCloseTo(0.4);
    expect(turnsMade(line, 1894)).toBe(2);
    expect(turnsMade(line, 1916)).toBeCloseTo(2.4);
  });

  it("spreads the turn it was moved to by hand over a longer time, forwards and backwards", () => {
    const by = (at: number) => turnsMade(line, at, at);
    expect([600, 700, 800, 900, 1000, 800].map(by)).toEqual([0, 0.25, 0.5, 0.75, 1, 0.5]);
    expect(by(1720)).toBeCloseTo(2);
    expect(turnsMade(line, 900, 700)).toBe(0.75);
    expect(turnsMade(line, 1700, 700)).toBe(1);
  });

  it("keeps the last known position until the cube is seen again", () => {
    const covered = yoursTimeline({ moves, gaps: [{ from: 1900, to: 3000 }] });
    expect([1899, 2500, 2999].map((at) => turnsMade(covered, at, at))).toEqual([1, 1, 1]);
    expect(turnsMade(covered, 3000)).toBe(4);
  });

  it("starts a step just before its first turn, or where the cube is seen again", () => {
    const step = { name: "oll" as const, start: 1000, first: 2000, end: 2100, case: null, whole: null };
    expect(startOf(step, line)).toBe(1789);
    expect(startOf({ ...step, first: 1000, start: 990 }, line)).toBe(990);
    expect(startOf(step, yoursTimeline({ moves, gaps: [{ from: 1900, to: 2050 }] }))).toBe(2049);
  });
});
