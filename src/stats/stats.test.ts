import { computeStats, trimmedIndices, type Solve } from "./stats";

const solve = (ms: number, penalty: Solve["penalty"] = "OK"): Solve => ({
  ms,
  penalty,
  scramble: "R U",
  date: 1_800_000_000,
});
const times = (...ms: number[]) => ms.map((m) => solve(m));

describe("computeStats", () => {
  it("counts solves, takes the mean and finds the best single", () => {
    const stats = computeStats(times(10000, 12000, 11000, 15000, 9000));
    expect(stats.count).toBe(5);
    expect(stats.mean).toBe(11400); // 57000 / 5
    expect(stats.current.single).toBe(9000);
    expect(stats.best.single).toBe(9000);
  });

  it("takes mo3 over the last three and the best three in a row", () => {
    const stats = computeStats(times(10000, 12000, 11000, 15000, 9000));
    expect(stats.current.mo3).toBeCloseTo(35000 / 3); // 11000, 15000, 9000
    expect(stats.best.mo3).toBe(11000); // 10000, 12000, 11000
  });

  it("takes ao5 by dropping the best and worst of the last five", () => {
    const stats = computeStats(times(10000, 12000, 11000, 15000, 9000, 20000));
    // last five: 12000 11000 15000 9000 20000 -> drop 9000, 20000 -> mean of 12000 11000 15000
    expect(stats.current.ao5).toBeCloseTo(38000 / 3);
    // first five: drop 9000, 15000 -> 10000 12000 11000
    expect(stats.best.ao5).toBe(11000);
  });

  it("takes ao12 dropping one at each end and ao100 dropping five at each end", () => {
    // 1s, 2s, ..., 100s
    const stats = computeStats(times(...Array.from({ length: 100 }, (_, i) => (i + 1) * 1000)));
    expect(stats.current.ao12).toBe(94500); // 89..100 -> mean of 90..99
    expect(stats.best.ao12).toBe(6500); // 1..12 -> mean of 2..11
    expect(stats.current.ao100).toBe(50500); // mean of 6..95
    expect(stats.best.ao100).toBe(50500);
  });

  it("applies +2 and DNF the way the WCA rules do", () => {
    const stats = computeStats([
      solve(10000),
      solve(12000, "+2"), // counts as 14000
      solve(11000, "DNF"),
      solve(9000),
      solve(13000),
    ]);
    expect(stats.mean).toBe(11500); // DNF left out: (10000 + 14000 + 9000 + 13000) / 4
    expect(stats.best.single).toBe(9000);
    expect(stats.current.mo3).toBe(Infinity); // DNF, 9000, 13000
    expect(stats.best.mo3).toBe(Infinity); // every mo3 here contains the DNF
    expect(stats.current.ao5).toBeCloseTo(37000 / 3); // drop 9000 and the DNF
  });

  it("makes an ao5 with two DNFs a DNF", () => {
    const stats = computeStats([solve(10000), solve(1, "DNF"), solve(11000), solve(1, "DNF"), solve(9000)]);
    expect(stats.current.ao5).toBe(Infinity);
  });

  it("gives every solve in the list its own ao5 and ao12", () => {
    const stats = computeStats(times(10000, 12000, 11000, 15000, 9000, 20000));
    expect(stats.rows.map((r) => r.time)).toEqual([10000, 12000, 11000, 15000, 9000, 20000]);
    expect(stats.rows.map((r) => r.ao5)).toEqual([null, null, null, null, 11000, expect.closeTo(38000 / 3)]);
    expect(stats.rows.every((r) => r.ao12 === null)).toBe(true);
  });
  it("cuts each time to hundredths before averaging, as cstimer does", () => {
    // The user's real ao5: 1.319+2, 0.933, DNF, 1.318, 1.814. cstimer prints "avg of 5: 2.14":
    // (3.31 + 1.31 + 1.81) / 3, not the 2.150 the raw milliseconds would give.
    const ao5 = [solve(1319, "+2"), solve(933), solve(897, "DNF"), solve(1318), solve(1814)];
    expect(computeStats(ao5).current.ao5).toBeCloseTo(6430 / 3);
    expect(computeStats(ao5, { trimBetter: "5%", trimWorse: "auto", milli: true }).current.ao5).toBeCloseTo(6451 / 3);
  });

  it("trims as many solves as the trimming settings say", () => {
    const five = times(1000, 2000, 3000, 4000, 10000);
    const ao5 = (trimBetter: string, trimWorse: string) => computeStats(five, { trimBetter, trimWorse, milli: false }).current.ao5;
    expect(ao5("0", "auto")).toBe(4000); // a plain mean
    expect(ao5("0", "1")).toBe(2500); // only the worst dropped
    expect(ao5("1", "0")).toBe(4750); // only the best dropped
    expect(ao5("50%", "auto")).toBe(3000); // median
    expect(ao5("5", "auto")).toBe(3000); // more than the window holds: down to the middle
    expect(computeStats(times(1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000), {
      trimBetter: "50%", trimWorse: "auto", milli: false,
    }).current.ao12).toBe(6500); // even window: mean of the middle two
    expect(computeStats(five).current.mo3).toBeCloseTo(17000 / 3); // mo3 never trims
  });

  it("says where each best window starts, so its solves can be listed", () => {
    const stats = computeStats(times(10000, 12000, 11000, 15000, 9000, 20000));
    expect(stats.bestAt).toEqual({ single: 4, mo3: 0, ao5: 0, ao12: null, ao100: null });
  });

  it("names the solves an average drops: best first, then worst", () => {
    expect(trimmedIndices([3310, 930, Infinity, 1310, 1810])).toEqual([1, 2]);
    expect(trimmedIndices([1, 2, 3, 4, 5], { trimBetter: "0", trimWorse: "1", milli: false })).toEqual([4]);
  });
});
