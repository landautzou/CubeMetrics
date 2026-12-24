import { lookAhead } from "./lookAhead";
import { parseMoves } from "../cube/moves";
import type { Shades } from "../cube/view";
import type { StepName } from "../tracking/steps";

const PAIR_FR = "R U R'";
const PAIR_FL = "L' U' L";
const PAIR_BL = "L U L'";
const PAIR_BR = "R' U' R";
const SUNE = "R U R' U R U2 R'";
const inverse = (alg: string) =>
  alg
    .split(" ")
    .filter(Boolean)
    .reverse()
    .map((move) => (move.endsWith("'") ? move[0] : move.endsWith("2") ? move : `${move}'`))
    .join(" ");

const SOLVE: [StepName, string][] = [
  ["cross", "F D2"],
  ["pair 1", PAIR_FR],
  ["pair 2", PAIR_FL],
  ["pair 3", PAIR_BL],
  ["pair 4", PAIR_BR],
  ["oll", SUNE],
  ["pll", "U"],
];
const startOf = (solve: [StepName, string][]) => inverse(solve.map(([, moves]) => moves).join(" "));
const shadesOf = (solve = SOLVE, start = startOf(solve)) =>
  lookAhead({ colour: "D", start, steps: solve.map(([name, moves]) => ({ name, moves: parseMoves(moves) })) });
const named = (shades: Shades, wanted: string) =>
  [...shades]
    .filter(([, shade]) => shade === wanted)
    .map(([piece]) => piece)
    .sort();
const LAST_LAYER = ["UB", "ULB", "UF", "UFL", "UL", "UR", "URB", "URF"].sort();

describe("the shades of a step", () => {
  it("leaves the cross in full colour, darkens the first pair, and hides the rest", () => {
    const cross = shadesOf()[0]!;
    expect(named(cross, "next")).toEqual(["RF", "RFD"]);
    expect(["RD", "FD", "DL", "DB"].filter((edge) => cross.has(edge))).toEqual([]);
    expect(named(cross, "hidden")).toHaveLength(20 - 4 - 2);
  });

  it("leaves solved pairs and this pair in full colour and darkens only the next one", () => {
    const second = shadesOf()[2]!;
    expect(["RF", "RFD", "FL", "FDL"].filter((piece) => second.has(piece))).toEqual([]);
    expect(named(second, "next")).toEqual(["DLB", "LB"]);
  });

  it("darkens the whole last layer during the last pair, and shades nothing after it", () => {
    const [last, oll, pll] = shadesOf().slice(4);
    expect(named(last!, "next")).toEqual(LAST_LAYER);
    expect(named(last!, "hidden")).toEqual([]);
    expect([oll!.size, pll!.size]).toEqual([0, 0]);
  });

  it("looks past a pair that was already done to the next one that takes turns", () => {
    const solve = SOLVE.map(([name, moves]): [StepName, string] => [name, name === "pair 2" ? "" : moves]);
    expect(named(shadesOf(solve)[1]!, "next")).toEqual(["DLB", "LB"]);
  });

  it("follows the pieces when the cube is turned in the hands", () => {
    const solve = SOLVE.map(([name, moves]): [StepName, string] => [
      name,
      name === "pair 2" ? `y' ${PAIR_FR} y` : moves,
    ]);
    const start = startOf(SOLVE.map(([name, moves]) => [name, name === "pair 2" ? "F U F'" : moves]));
    const without = SOLVE.map(([name, moves]): [StepName, string] => [name, name === "pair 2" ? "F U F'" : moves]);
    expect(shadesOf(solve, start)[1]).toEqual(shadesOf(without, start)[1]);
  });

  it("shades nothing when the step's pieces cannot be worked out", () => {
    const wrong = shadesOf(SOLVE, "R2 B L");
    expect(wrong[2]!.size).toBe(0);
    expect(shadesOf(SOLVE, "not a scramble").every((shades) => shades.size === 0)).toBe(true);
    expect(lookAhead({ colour: null, start: "", steps: [{ name: "cross", moves: [] }] })).toEqual([new Map()]);
  });
});
