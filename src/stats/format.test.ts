import { formatAverage, formatDiff, formatSingle, formatSolve, formatStatSolve } from "./format";

const solve = (ms: number, penalty: "OK" | "+2" | "DNF" = "OK") => ({ ms, penalty, scramble: "", date: 0 });

describe("time formatting", () => {
  it("cuts singles to hundredths, or keeps milliseconds when asked", () => {
    expect(formatSingle(12_349)).toBe("12.34");
    expect(formatSingle(12_349, { milli: true, format: "h" })).toBe("12.349");
    expect(formatAverage(12_345.6, { milli: true, format: "h" })).toBe("12.346");
  });

  it("writes long times as hh:mm:ss, mm:ss or plain seconds", () => {
    const long = 3_723_450; // 1 h 2 min 3.45 s
    expect(formatSingle(long)).toBe("1:02:03.45");
    expect(formatSingle(long, { milli: false, format: "m" })).toBe("62:03.45");
    expect(formatSingle(long, { milli: false, format: "s" })).toBe("3723.45");
    expect(formatSingle(61_230)).toBe("1:01.23");
  });

  it("marks penalties the way the list and cstimer's statistics do", () => {
    expect(formatSolve(solve(1_319, "+2"))).toBe("3.31+");
    expect(formatSolve(solve(897, "DNF"))).toBe("DNF");
    expect(formatStatSolve(solve(897, "DNF"))).toBe("DNF(0.89)");
    expect(formatStatSolve(solve(1_319, "+2"))).toBe("3.31+");
    expect(formatStatSolve(solve(1_318))).toBe("1.31");
  });

  it("signs differences, in milliseconds when asked", () => {
    expect(formatDiff(-780)).toBe("-0.78");
    expect(formatDiff(1_234, { milli: true, format: "h" })).toBe("+1.234");
    expect(formatDiff(0)).toBe("0.00");
  });
});
