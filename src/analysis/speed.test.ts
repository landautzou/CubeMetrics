import { averageTps, seenParts, speedAt, turnsSeen } from "./speed";
import type { StepRecord } from "../storage/solveStore";

const step = (name: StepRecord["name"], start: number, end: number): StepRecord => ({
  name,
  start,
  first: start,
  end,
  case: null,
  whole: null,
});
const steady = (from: number, to: number, every: number) =>
  Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, i) => ({ move: "R", at: from + i * every }));

describe("turnsSeen", () => {
  it("leaves out rotations and the turns made while the cube was not seen", () => {
    const moves = [
      { move: "R", at: 500 },
      { move: "y", at: 600 },
      { move: "U", at: 1500 },
      { move: "F", at: 2500 },
    ];
    expect(turnsSeen({ moves, steps: [step("cross", 0, 3000)] })).toEqual([500, 1500, 2500]);
    expect(turnsSeen({ moves, steps: [step("cross", 0, 3000)], gaps: [{ from: 1000, to: 2000 }] })).toEqual([
      500, 2500,
    ]);
  });
});

describe("averageTps", () => {
  it("runs from the first turn to the last, not from the start of the timer", () => {
    const steps = [step("cross", 0, 5000)];
    expect(averageTps({ moves: steady(3000, 5000, 500), steps })).toBeCloseTo(2);
    const putDown = [...steady(3000, 5000, 500), { move: "z2", at: 9000 }];
    expect(averageTps({ moves: putDown, steps })).toBeCloseTo(2);
  });

  it("is nothing for a single turn, which has no pace", () => {
    expect(averageTps({ moves: [{ move: "R", at: 500 }], steps: [step("cross", 0, 500)] })).toBe(0);
  });

  it("divides the turns seen by the time seen", () => {
    const moves = steady(500, 9500, 1000);
    const steps = [step("cross", 0, 4000), step("pair 1", 4000, 10_000)];
    expect(averageTps({ moves, steps })).toBeCloseTo(1);
    expect(averageTps({ moves: moves.slice(0, 5), steps, gaps: [{ from: 5000, to: 12_000 }] })).toBeCloseTo(1);
  });

  it("is nothing for a solve with no steps or none of it seen", () => {
    expect(averageTps({ moves: [], steps: [] })).toBe(0);
    expect(averageTps({ moves: [], steps: [step("cross", 0, 1000)], gaps: [{ from: 0, to: 1000 }] })).toBe(0);
  });
});

describe("seenParts", () => {
  it("cuts a stretch at what was not seen", () => {
    expect(seenParts(0, 1000)).toEqual([[0, 1000]]);
    expect(
      seenParts(0, 1000, [
        { from: 200, to: 300 },
        { from: 900, to: 1200 },
      ]),
    ).toEqual([
      [0, 200],
      [300, 900],
    ]);
    expect(seenParts(400, 600, [{ from: 300, to: 700 }])).toEqual([]);
  });
});

describe("speedAt", () => {
  it("is the pace of steady turning", () => {
    const moves = steady(0, 10_000, 200);
    expect(speedAt({ moves, steps: [step("cross", 0, 10_000)] }, 5000)).toBeCloseTo(5, 1);
  });

  it("does not drop beside a stretch that was not seen", () => {
    const moves = steady(100, 9900, 200);
    const record = { moves, steps: [step("cross", 0, 10_000)], gaps: [{ from: 5000, to: 7000 }] };
    expect(speedAt(record, 4950)).toBeGreaterThan(4.3);
    expect(speedAt(record, 7050)).toBeGreaterThan(4.3);
  });
});
