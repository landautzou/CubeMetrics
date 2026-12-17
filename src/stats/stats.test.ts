import { computeStats, findRound, personalBests, roundAt, type Solve } from "./stats";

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
    expect(stats.mean).toBe(11400);
    expect(stats.current.single).toBe(9000);
    expect(stats.best.single).toBe(9000);
  });

  it("takes mo3 over the last three and the best three in a row", () => {
    const stats = computeStats(times(10000, 12000, 11000, 15000, 9000));
    expect(stats.current.mo3).toBeCloseTo(35000 / 3);
    expect(stats.best.mo3).toBe(11000);
  });

  it("takes ao5 by dropping the best and worst of the last five", () => {
    const stats = computeStats(times(10000, 12000, 11000, 15000, 9000, 20000));
    expect(stats.current.ao5).toBeCloseTo(38000 / 3);
    expect(stats.best.ao5).toBe(11000);
  });

  it("takes ao12 dropping one at each end and ao100 dropping five at each end", () => {
    const stats = computeStats(times(...Array.from({ length: 100 }, (_, i) => (i + 1) * 1000)));
    expect(stats.current.ao12).toBe(94500);
    expect(stats.best.ao12).toBe(6500);
    expect(stats.current.ao100).toBe(50500);
    expect(stats.best.ao100).toBe(50500);
  });

  it("applies +2 and DNF the way the WCA rules do", () => {
    const stats = computeStats([solve(10000), solve(12000, "+2"), solve(11000, "DNF"), solve(9000), solve(13000)]);
    expect(stats.mean).toBe(11500);
    expect(stats.best.single).toBe(9000);
    expect(stats.current.mo3).toBe(Infinity);
    expect(stats.best.mo3).toBe(Infinity);
    expect(stats.current.ao5).toBeCloseTo(37000 / 3);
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
    const ao5 = [solve(1319, "+2"), solve(933), solve(897, "DNF"), solve(1318), solve(1814)];
    expect(computeStats(ao5).current.ao5).toBeCloseTo(6430 / 3);
    expect(computeStats(ao5, { trimBetter: "5%", trimWorse: "auto", milli: true }).current.ao5).toBeCloseTo(6451 / 3);
  });

  it("trims as many solves as the trimming settings say", () => {
    const five = times(1000, 2000, 3000, 4000, 10000);
    const ao5 = (trimBetter: string, trimWorse: string) =>
      computeStats(five, { trimBetter, trimWorse, milli: false }).current.ao5;
    expect(ao5("0", "auto")).toBe(4000);
    expect(ao5("0", "1")).toBe(2500);
    expect(ao5("1", "0")).toBe(4750);
    expect(ao5("50%", "auto")).toBe(3000);
    expect(ao5("5", "auto")).toBe(3000);
    expect(
      computeStats(times(1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 11000, 12000), {
        trimBetter: "50%",
        trimWorse: "auto",
        milli: false,
      }).current.ao12,
    ).toBe(6500);
    expect(computeStats(five).current.mo3).toBeCloseTo(17000 / 3);
  });

  it("finds the solves behind each best value", () => {
    const history = times(10000, 12000, 11000, 15000, 9000, 20000);
    const stats = computeStats(history);
    expect(findRound(stats, "single", "best")).toMatchObject({ start: 4, solves: [history[4]], value: 9000 });
    expect(findRound(stats, "mo3", "best")).toMatchObject({ start: 0, solves: history.slice(0, 3), value: 11000 });
    expect(findRound(stats, "ao5", "best")).toMatchObject({ start: 0, solves: history.slice(0, 5) });
  });

  it("finds the solves behind each current value", () => {
    const history = times(10000, 12000, 11000, 15000, 9000, 20000);
    const round = findRound(computeStats(history), "ao5", "current");
    expect(round).toMatchObject({ measure: "ao5", start: 1, solves: history.slice(1), value: 38000 / 3 });
  });

  it("finds no round when there are too few solves", () => {
    const stats = computeStats(times(10000, 12000, 11000));
    expect(findRound(stats, "ao5", "current")).toBeNull();
    expect(findRound(stats, "ao12", "best")).toBeNull();
    expect(findRound(computeStats([]), "single", "current")).toBeNull();
  });

  it("marks the solves an average drops, and none in a mean", () => {
    const ao5 = [solve(1319, "+2"), solve(933), solve(897, "DNF"), solve(1318), solve(1814)];
    expect([...roundAt(computeStats(ao5), "ao5", 0).trimmed]).toEqual([1, 2]);
    const worstOnly = computeStats(times(1, 2, 3, 4, 5), { trimBetter: "0", trimWorse: "1", milli: false });
    expect([...roundAt(worstOnly, "ao5", 0).trimmed]).toEqual([4]);
    expect([...roundAt(computeStats(ao5), "mo3", 0).trimmed]).toEqual([]);
  });

  it("marks each solve that beat every earlier one as a personal best", () => {
    const stats = computeStats([solve(12000), solve(13000), solve(11000, "+2"), solve(9000, "DNF"), solve(11990)]);
    expect([...personalBests(stats)]).toEqual([0, 4]);
    const milli = { trimBetter: "5%", trimWorse: "auto", milli: true };
    expect([...personalBests(computeStats([solve(12001), solve(12009)], milli))]).toEqual([0]);
    expect([...personalBests(computeStats([solve(12001), solve(12009)]))]).toEqual([0]);
  });
  it("finds the best single in a history too long to pass to Math.min", () => {
    const history = Array.from({ length: 150_000 }, (_, i) => solve(10_000 + (i % 1000)));
    expect(computeStats(history).best.single).toBe(10_000);
  }, 20_000);
});
