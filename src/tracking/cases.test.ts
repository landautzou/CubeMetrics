import { stepCases } from "./cases";
import { F2L_CASES, OLL_CASES, PLL_CASES } from "./caseTable";
import { cfopSteps } from "./steps";
import { parseMoves, type Move } from "../cube/moves";
import solve3at60 from "../fixtures/readings/solve-3-60.json";

const inverse = (text: string) =>
  parseMoves(text)
    .reverse()
    .map((m) => (m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`))
    .join(" ");

const timed = (moves: readonly Move[], from = 1000, every = 100) =>
  moves.map((move, i) => ({ move, at: from + i * every }));

function casesOf(scramble: string, solution: string) {
  const moves = timed(parseMoves(solution));
  return stepCases(scramble, moves, cfopSteps(scramble, moves)!);
}

const labels = (records: ReturnType<typeof stepCases>) => records.map((r) => [r.name, r.case, r.whole]);
const caseOf = (records: ReturnType<typeof stepCases>, name: string) => records.find((r) => r.name === name)?.case;

const SUNE = "R U R' U R U2 R'";
const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
const UA_PERM = "R U' R U R U R U' R' U' R2";
const Y_PERM = "F R U' R' U' R U R' F' R U R' U' R' F R F'";
const LINE_EO = "F R U R' U' F'";

describe("stepCases", () => {
  it("names the OLL that Sune solves OLL 27, and a PLL with nothing to do a skip", () => {
    expect(labels(casesOf(inverse(SUNE), SUNE))).toEqual([
      ["cross", null, null],
      ["pair 1", null, null],
      ["pair 2", null, null],
      ["pair 3", null, null],
      ["pair 4", null, null],
      ["oll", "OLL 27", null],
      ["pll", "PLL skip", null],
    ]);
  });

  it("keeps each step's times", () => {
    const moves = timed(parseMoves(T_PERM), 2000, 100);
    const steps = cfopSteps(inverse(T_PERM), moves, { start: 500 })!;
    const pll = stepCases(inverse(T_PERM), moves, steps).at(-1)!;
    expect(pll).toEqual({ name: "pll", start: 500, first: 2000, end: 3300, case: "PLL T", whole: null });
  });

  it("names the same OLL whichever colour is on top", () => {
    const heldWithFrontUp = (text: string) =>
      text.replace(/[UFDB]/g, (face) => ({ U: "F", F: "D", D: "B", B: "U" })[face]!);
    const records = casesOf(heldWithFrontUp(inverse(SUNE)), heldWithFrontUp(SUNE));
    expect(caseOf(records, "oll")).toBe("OLL 27");
  });

  it("names a T perm PLL T from any angle and after any last turn", () => {
    expect(caseOf(casesOf(inverse(T_PERM), T_PERM), "pll")).toBe("PLL T");
    expect(caseOf(casesOf(inverse(T_PERM), T_PERM), "oll")).toBe("OLL skip");
    expect(caseOf(casesOf(inverse(`U ${T_PERM}`), `U ${T_PERM}`), "pll")).toBe("PLL T");
    expect(caseOf(casesOf(inverse(`U2 ${T_PERM} U'`), `U2 ${T_PERM} U'`), "pll")).toBe("PLL T");
  });

  it("names both parts of a two-look OLL and the one-look case they solved together", () => {
    const solution = `${LINE_EO} ${SUNE}`;
    expect(labels(casesOf(inverse(solution), solution)).slice(5, 7)).toEqual([
      ["edges", "EO line", "OLL 40"],
      ["oll", "OCLL 27", null],
    ]);
  });

  it("names both parts of a two-look PLL and the one-look case they solved together", () => {
    const adjacent = `${T_PERM} U ${UA_PERM}`;
    expect(labels(casesOf(inverse(adjacent), adjacent)).slice(5)).toEqual([
      ["oll", "OLL skip", null],
      ["corners", "CPLL adjacent", "PLL Ga"],
      ["pll", "EPLL Ua", null],
    ]);
    const diagonal = `${Y_PERM} ${UA_PERM}`;
    expect(labels(casesOf(inverse(diagonal), diagonal)).slice(6)).toEqual([
      ["corners", "CPLL diagonal", "PLL Y"],
      ["pll", "EPLL Ua", null],
    ]);
  });

  it("gives a pair inserted with R U' R' the same F2L number in every slot", () => {
    for (const insert of ["R U' R'", "B U' B'", "L U' L'", "F U' F'"])
      expect(caseOf(casesOf(inverse(insert), insert), "pair 4")).toBe("F2L 1");
  });

  it("names the cases of a real corrected solve", () => {
    const moves = timed(solve3at60.key as Move[]);
    const steps = cfopSteps(solve3at60.scramble, moves, { startHold: parseMoves(solve3at60.startHold) })!;
    expect(labels(stepCases(solve3at60.scramble, moves, steps))).toEqual([
      ["cross", null, null],
      ["pair 1", null, null],
      ["pair 2", null, null],
      ["pair 3", "F2L 4", null],
      ["pair 4", "F2L 36", null],
      ["edges", "EO line", "OLL 55"],
      ["oll", "OCLL 22", null],
      ["pll", "PLL Ub", null],
    ]);
  });
});

describe("case table", () => {
  it("has OLL 1 to 57 and the 21 PLLs, each from its own pattern", () => {
    expect(Object.values(OLL_CASES).sort((a, b) => a - b)).toEqual(Array.from({ length: 57 }, (_, i) => i + 1));
    expect(Object.values(PLL_CASES).sort()).toEqual([
      "Aa",
      "Ab",
      "E",
      "F",
      "Ga",
      "Gb",
      "Gc",
      "Gd",
      "H",
      "Ja",
      "Jb",
      "Na",
      "Nb",
      "Ra",
      "Rb",
      "T",
      "Ua",
      "Ub",
      "V",
      "Y",
      "Z",
    ]);
  });

  it("has F2L 1 to 41, each from its own pattern", () => {
    expect(Object.values(F2L_CASES).sort((a, b) => a - b)).toEqual(Array.from({ length: 41 }, (_, i) => i + 1));
  });
});
