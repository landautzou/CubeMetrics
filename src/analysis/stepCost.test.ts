import { costliest, stepCosts, undoneTurns } from "./stepCost";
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
  it("counts turns that cancel or that a single turn would have done", () => {
    expect(undoneTurns(["U'", "U'", "U'"])).toEqual({ count: 2, runs: ["U' U' U'"] });
    expect(undoneTurns(["R", "R'"])).toEqual({ count: 2, runs: ["R R'"] });
    expect(undoneTurns(["U'", "U", "U'"])).toEqual({ count: 2, runs: ["U' U U'"] });
    expect(undoneTurns(["U2", "U2"])).toEqual({ count: 2, runs: ["U2 U2"] });
  });

  it("does not count a half turn made as two quarter turns", () => {
    expect(undoneTurns(["U", "U"])).toEqual({ count: 0, runs: [] });
    expect(undoneTurns(["R", "U'", "U'", "R'"])).toEqual({ count: 0, runs: [] });
  });

  it("leaves rotations out", () => {
    expect(undoneTurns(["x", "x'", "R", "y", "y'"])).toEqual({ count: 0, runs: [] });
  });
});

describe("stepCosts", () => {
  it("charges looking beyond 0.3 s before the first turn", () => {
    const [cost] = stepCosts(solve([{ name: "cross", look: 1170, moves: "F R D", gap: 200 }]), null);
    expect(cost).toMatchObject({ look: 1170, turn: 400, turns: 3, lookCost: 870, extraTurns: 0, cost: 870 });
  });

  it("charges the turns beyond J Perm's algorithm at the step's own pace", () => {
    const record = solve([
      { name: "cross", look: 300, moves: "F", gap: 0 },
      { name: "pair 1", look: 300, moves: "U' U' U' R R' U R' U' R", gap: 390, case: "F2L 3" },
    ]);
    const [, pair] = stepCosts(record, ALGS);
    expect(pair).toMatchObject({ turns: 9, alg: "F' U' F", extraTurns: 6, lookCost: 0 });
    expect(pair!.cost).toBeCloseTo(390 * 8 * (6 / 9), 5);
    expect(pair!.undone).toEqual(["U' U' U'", "R R'"]);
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

  it("counts a rotation as no turn, and charges nothing when J Perm's algorithm is longer", () => {
    const record = solve([{ name: "pair 1", look: 300, moves: "y' R' U' R", gap: 100, case: "F2L 3" }]);
    const [pair] = stepCosts(record, new Map([["F2L 3", "U R U' R' U' F' U F"]]));
    expect(pair).toMatchObject({ turns: 3, extraTurns: 0, cost: 0 });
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
      { name: "pair 1", look: 200, moves: "U R U' R'", gap: 500 },
    ]);
    expect(costliest(stepCosts(record, null))).toBe(1);
  });

  it("has no answer for a solve with no steps", () => {
    expect(costliest([])).toBeNull();
  });
});
