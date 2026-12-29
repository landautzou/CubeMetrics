import type { AnalysisRecord, StepRecord } from "../storage/solveStore";
import { caseFor } from "./cases";
import { caseTimes, createTurns, marksBack, slowestCases, toTrain, trainingFrom, withMark } from "./progress";

const step = (
  name: StepRecord["name"],
  key: string | null,
  at: [number, number, number],
  whole: string | null = null,
) => ({ name, case: key, whole, start: at[0], first: at[1], end: at[2] }) satisfies StepRecord;

const solve = (steps: StepRecord[], gaps?: AnalysisRecord["gaps"]): AnalysisRecord => ({
  id: 1,
  solveStart: 0,
  inspectionStart: null,
  ms: 10_000,
  penalty: "OK",
  videoStart: null,
  outcome: "full",
  colour: "U",
  hold: [],
  reason: null,
  read: null,
  moves: steps.flatMap(({ first, end }) => [
    { move: "R", at: first },
    { move: "U", at: end },
  ]),
  steps,
  ...(gaps ? { gaps } : {}),
});

describe("case times in solves", () => {
  it("averages recognition and turning per case, over every pair and both solves", () => {
    const times = caseTimes([
      solve([step("cross", null, [0, 100, 1100]), step("pair 1", "F2L 4", [1100, 1300, 2300])]),
      solve([step("cross", null, [0, 300, 2300]), step("pair 3", "F2L 4", [2300, 2900, 3400])]),
    ]);
    expect(times.get("Cross")).toEqual({ look: 200, turn: 1500, count: 2 });
    expect(times.get("F2L 4")).toEqual({ look: 400, turn: 750, count: 2 });
  });

  it("counts a two-look OLL and PLL for the one-look case too, without the look between the parts", () => {
    const times = caseTimes([
      solve([
        step("edges", "EO line", [0, 400, 1000], "OLL 45"),
        step("oll", "OCLL 27", [1000, 1500, 2300]),
        step("corners", "CPLL adjacent", [2300, 2800, 3800], "PLL T"),
        step("pll", "EPLL Ua", [3800, 4000, 5000]),
      ]),
    ]);
    expect(times.get("OLL 45")).toEqual({ look: 900, turn: 1400, count: 1 });
    expect(times.get("OLL 27")).toEqual({ look: 500, turn: 800, count: 1 });
    expect(times.get("PLL T")).toEqual({ look: 700, turn: 2000, count: 1 });
    expect(times.get("PLL Ua")).toEqual({ look: 200, turn: 1000, count: 1 });
    expect([...times.keys()].sort()).toEqual(["OLL 27", "OLL 45", "PLL T", "PLL Ua"]);
  });

  it("leaves out skips and steps the camera did not see in full", () => {
    const steps = [step("oll", "OLL 27", [0, 400, 1000]), step("pll", "PLL skip", [1000, 1000, 1000])];
    expect(caseTimes([solve(steps, [{ from: 900, to: 950 }])]).size).toBe(0);
  });

  it("puts the slowest first, each against its own group", () => {
    const at = (key: string, turn: number) =>
      solve([step(key.startsWith("PLL") ? "pll" : "pair 1", key, [0, 0, turn])]);
    const times = caseTimes([at("PLL T", 2000), at("PLL E", 2200), at("F2L 4", 500), at("F2L 5", 1000)]);
    expect(slowestCases(times).map(({ key }) => key)).toEqual(["F2L 5", "PLL E", "PLL T", "F2L 4"]);
  });
});

describe("what is kept", () => {
  it("reads back only what it knows", () => {
    expect(trainingFrom(null)).toEqual({
      list: "slowest",
      picked: [],
      crossLength: 6,
      marks: {},
      showMoves: false,
      ways: {},
      tries: [],
    });
    const saved = {
      list: "OLL",
      picked: ["OLL 27", "OLL 99"],
      crossLength: 8,
      marks: { "PLL Na": "learning", "PLL T": "loved", "PLL Q": "known" },
      showMoves: true,
      ways: {
        "PLL T": [{ moves: "R U2 y R'", after: 3 }, { moves: "R up", after: 4 }, { moves: 5, after: 5 }, null],
        "PLL E": "R",
        "PLL Q": [{ moves: "R", after: 1 }],
      },
      tries: [
        { key: "PLL T", ms: 1_500, at: 9 },
        { key: "PLL Q", ms: 1, at: 1 },
      ],
    };
    expect(trainingFrom(saved)).toEqual({
      list: "OLL",
      picked: ["OLL 27"],
      crossLength: 8,
      marks: { "PLL Na": "learning" },
      showMoves: true,
      ways: { "PLL T": [{ moves: "R U2 y R'", after: 3 }] },
      tries: [{ key: "PLL T", ms: 1_500, at: 9 }],
    });
  });

  it("marks cases, changes the mark, takes it off, and puts back what they had without touching others", () => {
    const learning = withMark({}, ["PLL Na"], "learning");
    expect(withMark(learning, ["PLL Na"], "known")).toEqual({ "PLL Na": "known" });
    expect(withMark(learning, ["PLL Na"], null)).toEqual({});
    const both = withMark(learning, ["PLL Na", "PLL T"], "known");
    expect(both).toEqual({ "PLL Na": "known", "PLL T": "known" });
    const later = withMark(both, ["PLL E"], "learning");
    expect(marksBack(later, ["PLL Na", "PLL T"], learning)).toEqual({ "PLL Na": "learning", "PLL E": "learning" });
  });
});

describe("what comes up", () => {
  const slowest = ["PLL E", "OLL 27"].map((key) => caseFor(key)!);

  it("is the picked cases of the open list, or the whole list when none of it is picked", () => {
    const picked = ["PLL T", "OLL 27"];
    expect(toTrain({ list: "PLL", picked }, slowest)).toEqual(["PLL T"]);
    expect(toTrain({ list: "OLL", picked }, slowest)).toEqual(["OLL 27"]);
    expect(toTrain({ list: "F2L", picked }, slowest)).toHaveLength(41);
    expect(toTrain({ list: "slowest", picked: [] }, slowest)).toEqual(["PLL E", "OLL 27"]);
    expect(toTrain({ list: "slowest", picked: [] }, [])).toEqual([]);
    expect(toTrain({ list: "cross", picked }, slowest)).toEqual(["Cross"]);
  });
});

describe("whose turn it is", () => {
  it("gives every picked case once before one comes again, and never the same twice in a row", () => {
    let seed = 7;
    const next = createTurns(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const picked = ["PLL T", "PLL E", "PLL F"];
    const given = Array.from({ length: 30 }, () => next(picked)!);
    for (let i = 0; i < 30; i += 3) expect(new Set(given.slice(i, i + 3)).size).toBe(3);
    expect(given.every((key, i) => key !== given[i - 1])).toBe(true);
  });

  it("repeats a case picked alone, drops one no longer picked, and gives nothing when none is", () => {
    const next = createTurns(() => 0);
    expect([next(["PLL T"]), next(["PLL T"])]).toEqual(["PLL T", "PLL T"]);
    next(["PLL E", "PLL F"]);
    expect(next(["PLL Z"])).toBe("PLL Z");
    expect(next([])).toBeNull();
  });
});
