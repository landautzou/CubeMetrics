import { analysisFor } from "../storage/library";
import type { AnalysisRecord, StepRecord } from "../storage/solveStore";
import { overTime } from "./overTime";

const day = (month: number, date: number, hour = 12) => new Date(2026, month - 1, date, hour).getTime() / 1000;
const today = new Date(2026, 11, 31, 18);

let id = 0;
const solves = (count: number, date: number, time: number) =>
  Array.from({ length: count }, (_, i) => ({ id: ++id, date: date + i, time }));

const step = (name: StepRecord["name"], start: number, end: number): StepRecord => ({
  name,
  start,
  first: start,
  end,
  case: null,
  whole: null,
});
const PAIRS = [1, 2, 3, 4].map((n) => step(`pair ${n}` as StepRecord["name"], 1000 + n * 1000, 2000 + n * 1000));
const read = (of: { id: number }, steps: StepRecord[], gaps?: AnalysisRecord["gaps"]): AnalysisRecord => ({
  ...analysisFor({ id: of.id, ms: 9000, penalty: "OK" }, 0, null),
  outcome: "full",
  steps,
  ...(gaps ? { gaps } : {}),
});

describe("progress over time", () => {
  it("averages each day, leaves out days with fewer than five solves, and ignores DNFs", () => {
    const all = [
      ...solves(5, day(12, 1), 10_000),
      ...solves(4, day(12, 2), 1_000),
      ...solves(5, day(12, 3), 8_000),
      ...solves(1, day(12, 3), Infinity),
      ...solves(1, day(12, 3), 14_000),
    ];
    const { unit, count, points } = overTime({ solves: all, history: [], range: "all", today });
    expect({ unit, count }).toEqual({ unit: "day", count: 15 });
    expect(points.map(({ at, mean, count: n }) => [new Date(at).getDate(), mean, n])).toEqual([
      [1, 10_000, 5],
      [3, 9_000, 6],
    ]);
  });

  it("goes to weeks that start on Monday, then to months, as the time gets longer", () => {
    const sunday = solves(5, day(11, 1), 10_000);
    const monday = solves(5, day(11, 2), 9_000);
    const weekly = overTime({
      solves: [...sunday, ...monday, ...solves(5, day(12, 30), 8_000)],
      history: [],
      range: "all",
      today,
    });
    expect(weekly.unit).toBe("week");
    expect(weekly.points.map(({ at }) => new Date(at).getDay())).toEqual([1, 1, 1]);
    const monthly = overTime({
      solves: [...solves(5, day(1, 2), 9_000), ...sunday],
      history: [],
      range: "all",
      today,
    });
    expect(monthly.unit).toBe("month");
    expect(monthly.points.map(({ at }) => [new Date(at).getMonth(), new Date(at).getDate()])).toEqual([
      [0, 1],
      [10, 1],
    ]);
  });

  it("compares the last solves with the first ones in the chosen time, never counting one twice", () => {
    const all = [
      ...solves(100, day(1, 1), 20_000),
      ...solves(15, day(12, 10), 12_000),
      ...solves(15, day(12, 20), 10_000),
    ];
    const change = (range: "month" | "all") => overTime({ solves: all, history: [], range, today }).change;
    expect(change("month")).toEqual({ solves: 15, was: 12_000, now: 10_000 });
    expect(change("all")).toMatchObject({ solves: 50, was: 20_000 });
    expect(overTime({ solves: all.slice(-20), history: [], range: "all", today }).change).toBeNull();
  });

  it("times each step only in solves where the camera saw all of it", () => {
    const all = solves(7, day(12, 1), 9_000);
    const whole = [
      step("cross", 0, 2000),
      ...PAIRS,
      step("edges", 6000, 6500),
      step("oll", 6500, 7000),
      step("pll", 7000, 9000),
    ];
    const history = [
      ...all.slice(0, 5).map((one) => read(one, whole)),
      read(all[5]!, [step("cross", 0, 1000), ...PAIRS.slice(0, 3)]),
      read(all[6]!, whole, [{ from: 2500, to: 2600 }]),
    ];
    const { phases } = overTime({ solves: all, history, range: "all", today });
    expect(phases.map(({ phase, points }) => [phase, points[0]?.mean, points[0]?.count])).toEqual([
      ["cross", 11_000 / 7 + 2000 / 7, 7],
      ["F2L", 4000, 5],
      ["OLL", 1000, 6],
      ["PLL", 2000, 6],
    ]);
  });
});
