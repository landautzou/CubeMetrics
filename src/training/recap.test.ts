import type { AnalysisRecord, CaseKey, MoveEvent, StepRecord } from "../storage/solveStore";
import { inPeriod, recapOf, stepsSeen, unnecessaryTurns, type Period, type TimedSolve } from "./recap";

const TODAY = new Date(2026, 11, 26, 20);
const at = (day: number, minute = 0) => new Date(2026, 11, day, 10, minute).getTime() / 1000;

const timed = (seconds: readonly number[], day = 26, firstId = 1): TimedSolve[] =>
  seconds.map((s, i) => ({ id: firstId + i, date: at(day, i), penalty: "OK", time: s * 1000 }));

interface MadeStep {
  name: StepRecord["name"];
  look: number;
  moves: string;
  gap?: number;
  case?: CaseKey;
  whole?: CaseKey;
}

function record(id: number, parts: readonly MadeStep[], gaps?: AnalysisRecord["gaps"]): AnalysisRecord {
  const moves: MoveEvent[] = [];
  let now = 0;
  const steps = parts.map((part): StepRecord => {
    const start = now;
    now += part.look;
    const first = now;
    part.moves.split(" ").forEach((move, i) => {
      if (i > 0) now += part.gap ?? 100;
      moves.push({ move, at: now });
    });
    return { name: part.name, start, first, end: now, case: part.case ?? null, whole: part.whole ?? null };
  });
  return {
    id,
    solveStart: 0,
    inspectionStart: null,
    ms: now,
    penalty: "OK",
    videoStart: null,
    outcome: "full",
    colour: "D",
    hold: [],
    reason: null,
    read: null,
    moves,
    steps,
    ...(gaps ? { gaps } : {}),
  };
}

const NONE = { single: null, ao5: null, ao12: null, ao100: null };
const recap = (solves: TimedSolve[], more: Partial<Parameters<typeof recapOf>[0]> & { period?: Period } = {}) =>
  recapOf({
    solves,
    period: "today",
    today: TODAY,
    bests: { best: NONE, bestAt: NONE },
    history: [],
    movesFor: () => null,
    ...more,
  });

const T = "R U R' U' R' F R2 U' R' U' R U R' F'";

describe("which solves", () => {
  it("takes the solves of the day, or the last 25 or 50 whatever their day", () => {
    const solves = [...timed(Array(40).fill(15), 25), ...timed([14, 14, 14], 26, 41)];
    expect(inPeriod(solves, "today", TODAY)).toEqual([40, 41, 42]);
    expect(inPeriod(solves, "25", TODAY)).toHaveLength(25);
    expect(inPeriod(solves, "25", TODAY)[0]).toBe(18);
    expect(inPeriod(solves, "50", TODAY)).toHaveLength(43);
  });

  it("compares the average with the solves before them, without DNFs", () => {
    const solves = [...timed(Array(12).fill(15), 25), ...timed([14, 13, Infinity], 26, 13)];
    expect(recap(solves)).toMatchObject({ count: 3, average: 13_500, usual: 15_000 });
    expect(recap(solves.slice(1)).usual).toBeNull();
  });

  it("has nothing to say about a day without solves", () => {
    expect(recap(timed([15, 15], 25))).toMatchObject({
      count: 0,
      average: null,
      good: [],
      losses: [],
      timeLosses: [],
      drill: null,
    });
  });
});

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

describe("the time lost in a step", () => {
  it("splits it into recognition, pauses and turns without counting a moment twice", () => {
    const [cross] = stepsSeen(record(1, [{ name: "cross", look: 800, moves: "R D D' F", gap: 600 }]), () => null);
    expect(cross!.causes).toEqual({ recognition: 500, pauses: 900, turns: (900 * 2) / 4 });
  });

  it("joins the two looks of an OLL, and leaves an unfinished or unseen one out", () => {
    const edges: MadeStep = { name: "edges", look: 500, moves: "F R F'" };
    const corners: MadeStep = { name: "oll", look: 700, moves: "R U R'" };
    const names = (one: AnalysisRecord) => stepsSeen(one, () => null).map(({ step }) => step);
    const [oll] = stepsSeen(record(1, [edges, corners]), () => null);
    expect(oll).toMatchObject({ step: "oll", look: 1200, time: 1600, causes: { recognition: 600 } });
    expect(names(record(1, [edges]))).toEqual([]);
    expect(names(record(1, [edges, corners], [{ from: 100, to: 200 }]))).toEqual([]);
  });
});

describe("with the camera", () => {
  const read = (id: number, look: number) =>
    record(id, [
      { name: "cross", look: 100, moves: "R D F" },
      { name: "pair 1", look, moves: "R U R'", case: "F2L 4" },
      { name: "pair 2", look: 500, moves: "R U R'", case: "F2L 10" },
      { name: "pll", look: 200, moves: `${T} R R'`, case: "PLL T" },
    ]);
  const movesFor = (key: CaseKey) => (key === "PLL T" ? T : null);
  const seen = recap(timed([14, 15, 16]), { history: [read(1, 1300), read(2, 1700)], movesFor });

  it("averages every step over the solves it read, and names the two that cost the most", () => {
    expect(seen.read).toBe(2);
    expect(seen.steps.map(({ step, lost }) => [step, lost === null ? null : Math.round(lost)])).toEqual([
      ["cross", 0],
      ["pair 1", 1200],
      ["pair 2", 200],
      ["pair 3", null],
      ["pair 4", null],
      ["oll", null],
      ["pll", 188],
    ]);
    expect(seen.losses.map(({ step, mainly }) => [step, mainly])).toEqual([
      ["pair 1", "recognition"],
      ["pair 2", "recognition"],
    ]);
    expect(seen.timeLosses).toEqual([]);
  });

  it("points at the solve where it was worst", () => {
    expect(seen.losses[0]).toMatchObject({ look: 1500, solves: 2, worst: { solve: 1, part: 1, look: 1700 } });
  });

  it("drills the cases that cost the most in that part of the solve, worst first", () => {
    expect(seen.drill).toEqual({ set: "F2L", keys: ["F2L 4", "F2L 10"], mainly: "recognition" });
  });

  it("drills the cross when that is the biggest loss", () => {
    const history = [record(1, [{ name: "cross", look: 100, moves: "R R' R D D' F", gap: 200 }])];
    expect(recap(timed([14]), { history }).drill).toEqual({ set: "cross", keys: ["Cross"], mainly: "turns" });
  });

  it("gives no loss and no drill when nothing cost time", () => {
    const history = [record(1, [{ name: "cross", look: 100, moves: "R D F" }])];
    expect(recap(timed([14]), { history })).toMatchObject({ read: 1, losses: [], drill: null });
  });
});

describe("without the camera", () => {
  it("finds the solves far above the rest, and gives no drill", () => {
    const found = recap(timed([14, 14, 14, 14, 14, 19]));
    expect(found).toMatchObject({ read: 0, drill: null });
    expect(found.timeLosses).toMatchObject([{ kind: "slow", solves: [5], without: 14_000, solve: 5 }]);
    expect(found.timeLosses[0]!.lost).toBeCloseTo(833.3, 1);
  });

  it("names +2 penalties and getting slower, the two that cost the most", () => {
    const solves = timed([13, 13, 13, 13, 14, 14, 14, 14, 15, 15, 15, 15]);
    solves[4]!.penalty = "+2";
    expect(recap(solves).timeLosses).toMatchObject([
      { kind: "slowing", lost: 1000, run: { size: 4, first: 13_000, last: 15_000 } },
      { kind: "slow", without: 13_500 },
    ]);
  });
});

describe("what went well", () => {
  it("names a record only when there was an earlier one to beat", () => {
    const solves = [...timed(Array(12).fill(15), 25), ...timed([14, 13], 26, 13)];
    const bests = {
      best: { ...NONE, single: 13_000, ao5: 14_600, ao12: 14_900 },
      bestAt: { ...NONE, single: 13, ao5: 9, ao12: 2 },
    };
    expect(recap(solves, { bests }).good).toEqual([
      { kind: "single", ms: 13_000 },
      { kind: "average", size: 12, ms: 14_900 },
    ]);
    expect(recap(timed([14, 13]), { bests: { ...bests, bestAt: { ...NONE, single: 1 } } }).good).toEqual([
      { kind: "fastest", ms: 13_000 },
    ]);
  });

  it("names the step that got the most faster than in the solves before", () => {
    const pll = (id: number, gap: number) => record(id, [{ name: "pll", look: 100, moves: "R U R", gap }]);
    const solves = [...timed([15, 15, 15, 15, 15], 25), ...timed([14, 14, 14, 14, 14], 26, 6)];
    const history = solves.map(({ id }) => pll(id, id <= 5 ? 300 : 200));
    expect(recap(solves, { history }).good).toEqual([{ kind: "step", step: "pll", now: 500, was: 700 }]);
  });

  it("names getting faster and a round without penalties", () => {
    const solves = timed([15, 15, 15, 15, 14, 14, 14, 14, 13, 13, 13, 13]);
    expect(recap(solves).good).toEqual([
      { kind: "faster", run: { size: 4, first: 15_000, last: 13_000 } },
      { kind: "clean", count: 12 },
    ]);
  });
});
