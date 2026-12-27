import { PAUSE_MS, costliest, pace, pauses, stepCosts, undoneTurns, unnecessaryTurns } from "./stepCost";
import type { CaseKey, MoveEvent, StepRecord } from "../storage/solveStore";

function solve(parts: { name: StepRecord["name"]; look: number; moves: string; gap: number; case?: CaseKey }[]) {
  const moves: MoveEvent[] = [];
  const steps: StepRecord[] = [];
  let at = 0;
  for (const part of parts) {
    const start = at;
    at += part.look;
    const first = at;
    const list = part.moves.split(" ");
    list.forEach((move, i) => {
      if (i > 0) at += part.gap;
      moves.push({ move, at });
    });
    steps.push({ name: part.name, start, first, end: at, case: part.case ?? null, whole: null });
  }
  return { moves, steps };
}

const ALGS = new Map<CaseKey, string>([["F2L 3", "F' U' F"]]);

describe("undoneTurns", () => {
  it("counts turns that cancel or that a single turn would have done, and names that turn", () => {
    expect(undoneTurns(["U'", "U'", "U'"])).toEqual({
      count: 2,
      runs: [{ moves: ["U'", "U'", "U'"], net: "U", extra: 2 }],
    });
    expect(undoneTurns(["R", "R'"])).toEqual({ count: 2, runs: [{ moves: ["R", "R'"], net: null, extra: 2 }] });
    expect(undoneTurns(["U'", "U", "U'"])).toEqual({
      count: 2,
      runs: [{ moves: ["U'", "U", "U'"], net: "U'", extra: 2 }],
    });
    expect(undoneTurns(["U2", "U2"])).toEqual({ count: 2, runs: [{ moves: ["U2", "U2"], net: null, extra: 2 }] });
    expect(undoneTurns(["F", "F'", "F2"])).toEqual({
      count: 1,
      runs: [{ moves: ["F", "F'", "F2"], net: "F2", extra: 1 }],
    });
  });

  it("adds up the turns wasted in every run", () => {
    expect(undoneTurns(["L", "L'", "D", "U", "U", "U", "R"]).count).toBe(4);
  });

  it("does not count a half turn made as two quarter turns", () => {
    expect(undoneTurns(["U", "U"])).toEqual({ count: 0, runs: [] });
    expect(undoneTurns(["R", "U'", "U'", "R'"])).toEqual({ count: 0, runs: [] });
  });

  it("leaves rotations out", () => {
    expect(undoneTurns(["x", "x'", "R", "y", "y'"])).toEqual({ count: 0, runs: [] });
  });
});

const T = "R U R' U' R' F R2 U' R' U' R U R' F'";

describe("unnecessary turns", () => {
  it("allows the turns that line up the top layer before and after the algorithm", () => {
    expect(unnecessaryTurns(["U", ...T.split(" "), "U2"], T)).toBe(0);
    expect(unnecessaryTurns(["y", "U'", ...T.split(" ")], T)).toBe(0);
  });

  it("counts lining up that cancels, and turns beyond the algorithm", () => {
    expect(unnecessaryTurns(["U", "U'", ...T.split(" ")], T)).toBe(2);
    expect(unnecessaryTurns([...T.split(" "), "R", "R'"], T)).toBe(2);
  });

  it("counts only turns that cancel when no algorithm is known", () => {
    expect(unnecessaryTurns(["R", "D", "D'", "F"], null)).toBe(2);
  });

  it("ignores the line-up turn a listed pair starts with", () => {
    expect(unnecessaryTurns(["R", "U'", "R'"], "U R U' R'")).toBe(0);
  });
});

describe("stepCosts", () => {
  it("charges looking beyond 0.3 s before the first turn", () => {
    const [cost] = stepCosts(solve([{ name: "cross", look: 1170, moves: "F R D", gap: 200 }]), null);
    expect(cost).toMatchObject({
      look: 1170,
      turn: 400,
      turns: 3,
      extraTurns: 0,
      causes: { recognition: 870 },
      cost: 870,
    });
  });

  it("charges the turns beyond J Perm's algorithm at the step's own pace", () => {
    const record = solve([
      { name: "cross", look: 300, moves: "F", gap: 0 },
      { name: "pair 1", look: 300, moves: "U' U' U' R R' U R' U' R", gap: 390, case: "F2L 3" },
    ]);
    const [, pair] = stepCosts(record, ALGS);
    expect(pair).toMatchObject({ turns: 9, alg: "F' U' F", extraTurns: 5, causes: { recognition: 0 } });
    expect(pair!.cost).toBeCloseTo(390 * 8 * (5 / 9), 5);
    expect(pair!.undone).toEqual([
      { moves: ["U'", "U'", "U'"], net: "U", extra: 2 },
      { moves: ["R", "R'"], net: null, extra: 2 },
    ]);
  });

  it("charges only the undone turns when J Perm's list has no algorithm for the case", () => {
    const record = solve([
      { name: "cross", look: 300, moves: "F", gap: 0 },
      { name: "pair 1", look: 300, moves: "U' U' U' R R' U R' U' R", gap: 390, case: "F2L 3" },
    ]);
    const [, pair] = stepCosts(record, null);
    expect(pair).toMatchObject({ alg: null, extraTurns: 4 });
    expect(pair!.cost).toBeCloseTo(390 * 8 * (4 / 9), 5);
  });

  it("charges each pause inside the step beyond 0.3 s, and no turn for the same moment", () => {
    const [pair] = stepCosts(solve([{ name: "pair 1", look: 200, moves: "R D D' F", gap: 600 }]), null);
    expect(pair).toMatchObject({ longestPause: 600, causes: { recognition: 0, pauses: 900, turns: 450 }, cost: 1350 });
  });

  it("measures the turns against the user's own moves when given, and still shows the listed ones", () => {
    const record = solve([{ name: "pair 1", look: 200, moves: "R U R' U' R U R'", gap: 100, case: "F2L 3" }]);
    expect(stepCosts(record, ALGS)[0]).toMatchObject({ extraTurns: 4 });
    expect(stepCosts(record, ALGS, () => "R U R' U' R U R'")[0]).toMatchObject({ extraTurns: 0, alg: "F' U' F" });
  });

  it("counts a rotation as no turn, and charges nothing when J Perm's algorithm is longer", () => {
    const record = solve([{ name: "pair 1", look: 200, moves: "y' R' U' R", gap: 100, case: "F2L 3" }]);
    const [pair] = stepCosts(record, new Map([["F2L 3", "U R U' R' U' F' U F"]]));
    expect(pair).toMatchObject({ turns: 3, extraTurns: 0, cost: 0 });
  });

  it("counts tilting the cube before the first turn as looking, not turning", () => {
    const [cost] = stepCosts(solve([{ name: "pll", look: 200, moves: "x' x U R U' R'", gap: 250 }]), null);
    expect(cost).toMatchObject({ look: 700, turn: 750, turns: 4, causes: { recognition: 400 } });
  });

  it("gives a step's turns a second from its first turn to its last", () => {
    const parts = (moves: string) => solve([{ name: "pll", look: 900, moves, gap: 200 }]);
    expect(stepCosts(parts("y R U R' U'"), null)[0]!.perSecond).toBeCloseTo(5);
    expect(stepCosts(parts("R U"), null)[0]!.perSecond).toBeNull();
    expect(stepCosts(parts("y y'"), null)[0]).toMatchObject({ look: 900, turn: 200, turns: 0, perSecond: null });
  });

  it("gives each step its own moves when two moves share a time", () => {
    const record = solve([
      { name: "cross", look: 300, moves: "F R", gap: 100 },
      { name: "pair 1", look: 0, moves: "U R U' R'", gap: 0 },
    ]);
    const costs = stepCosts(record, null);
    expect(costs.map((c) => c.turns)).toEqual([2, 4]);
  });
});

describe("costliest", () => {
  it("picks the step with the most time to gain", () => {
    const record = solve([
      { name: "cross", look: 600, moves: "F R D", gap: 300 },
      { name: "pair 1", look: 1500, moves: "U R U' R'", gap: 200 },
      { name: "pair 2", look: 300, moves: "U' U' U' R", gap: 200 },
    ]);
    expect(costliest(stepCosts(record, null))).toBe(1);
  });

  it("picks the longest step when nothing has time to gain", () => {
    const record = solve([
      { name: "cross", look: 200, moves: "F R D", gap: 300 },
      { name: "pair 1", look: 200, moves: "U R U' R'", gap: 400 },
    ]);
    expect(costliest(stepCosts(record, null))).toBe(1);
  });

  it("has no answer for a solve with no steps", () => {
    expect(costliest([])).toBeNull();
  });
});

const at = (move: string, time: number): MoveEvent => ({ move, at: time });
const step = (name: StepRecord["name"], start: number, first: number, end: number): StepRecord => ({
  name,
  start,
  first,
  end,
  case: null,
  whole: null,
});

describe("pauses", () => {
  const held = {
    moves: [
      at("R", 700),
      at("U", 900),
      at("R'", 1000),
      at("y", 1800),
      at("U", 2000),
      at("U", 2499),
      at("U", 3100),
      at("R", 3200),
      at("U", 3300),
      at("R'", 3400),
      at("U", 3900),
      at("R", 4000),
      at("R'", 4600),
    ],
    steps: [step("cross", 0, 700, 2499), step("pair 1", 2499, 3100, 4600)],
  };

  it("finds each stillness of half a second or more, timing the first from the timer's start", () => {
    expect(pauses(held)).toEqual([
      { at: 0, ms: 700, step: 0, before: "R", nth: 1, of: 1, startsStep: true },
      { at: 1000, ms: 800, step: 0, before: "y", nth: 1, of: 1, startsStep: false },
      { at: 2499, ms: 601, step: 1, before: "U", nth: 1, of: 3, startsStep: true },
      { at: 3400, ms: 500, step: 1, before: "U", nth: 3, of: 3, startsStep: false },
      { at: 4000, ms: 600, step: 1, before: "R'", nth: 2, of: 2, startsStep: false },
    ]);
  });

  it("keeps a pause after tilting the cube at the start of a step as part of its start", () => {
    const found = pauses(solve([{ name: "pll", look: 600, moves: "x' x U R", gap: 700 }]));
    expect(found.map((pause) => pause.startsStep)).toEqual([true, true, true, false]);
  });

  it("does not call a stretch the camera did not see stillness", () => {
    const whole = { ...held, gaps: [{ from: 1000, to: 1700 }] };
    expect(pauses(whole).map((p) => p.at)).toEqual([0, 2499, 3400, 4000]);
    const slow = { moves: [at("R", 100), at("U", 3000)], steps: [step("cross", 0, 100, 3000)] };
    expect(pauses({ ...slow, gaps: [{ from: 1000, to: 2200 }] }).map((p) => [p.at, p.ms])).toEqual([
      [100, 900],
      [2200, 800],
    ]);
  });

  it("finds none in a solve turned without stopping", () => {
    const quick = { moves: [at("R", 100), at("U", 400), at("R'", 899)], steps: [step("cross", 0, 100, 899)] };
    expect(pauses(quick)).toEqual([]);
    expect(PAUSE_MS).toBe(500);
  });
});

describe("pace", () => {
  it("counts turns and rotations made, and turns a second from the first turn to the last", () => {
    const record = {
      hold: ["x2"],
      moves: [at("x", 1100), at("R", 1200), at("U", 1500), at("y'", 2000), at("R'", 2500), at("U'", 3000)],
      steps: [step("cross", 1000, 1200, 3000)],
    };
    expect(pace(record)).toEqual({ turns: 4, rotations: 2, perSecond: (3 / 1800) * 1000 });
  });

  it("leaves out what the camera did not see, both the time and the turns worked out for it", () => {
    const record = {
      moves: [at("R", 500), at("U", 1000), at("F", 2200), at("D", 2600), at("L", 3000), at("U'", 4000)],
      steps: [step("cross", 0, 500, 4000)],
      gaps: [{ from: 2000, to: 3000 }],
    };
    expect(pace(record)).toEqual({ turns: 6, rotations: 0, perSecond: 0.8 });
  });

  it("is still for a solve with no steps", () => {
    expect(pace({ moves: [], steps: [] })).toEqual({ turns: 0, rotations: 0, perSecond: 0 });
  });
});
