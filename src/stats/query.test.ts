import { queryList } from "./query";
import { computeStats, type Solve } from "./stats";
import { DEFAULT_FORMAT } from "../stats/format";

// Dates are local times, so the date search works in any time zone.
const at = (day: number, h: number, m: number) => new Date(2026, 11, day, h, m).getTime() / 1000;
const solves: Solve[] = [
  { ms: 20_910, penalty: "OK", scramble: "R2 U' F", date: at(15, 9, 0) }, // 1
  { ms: 12_000, penalty: "+2", scramble: "L  D2 B'", date: at(15, 9, 1), comment: "Lockup on PLL" }, // 2: 14.00+
  { ms: 9_000, penalty: "DNF", scramble: "U R2 U'", date: at(16, 19, 30) }, // 3
  { ms: 20_950, penalty: "OK", scramble: "B F2", date: at(16, 19, 36) }, // 4
  { ms: 3_100, penalty: "OK", scramble: "D", date: at(16, 20, 0) }, // 5
  { ms: 14_000, penalty: "OK", scramble: "F", date: at(16, 20, 1) }, // 6: ties with 2
];
const rows = computeStats(solves).rows;
const shown = (query: string, sort: "time" | "ao5" | "ao12" | null = null) =>
  queryList(solves, rows, query, sort, DEFAULT_FORMAT).map((i) => i + 1);

describe("queryList", () => {
  it("lists every solve, newest first, when there is no search or sort", () => {
    expect(shown("")).toEqual([6, 5, 4, 3, 2, 1]);
    expect(shown("   ")).toEqual([6, 5, 4, 3, 2, 1]);
  });

  it.each([
    ["a solve number", "4", [4]],
    ["the start of a time, by digits", "20", [4, 1]],
    ["the start of a time", "20.9", [4, 1]],
    ["a +2 by its shown time", "14.00", [6, 2]],
    ["a penalty", "DNF", [3]],
    ["a penalty, any case", "dnf", [3]],
    ["a +2 penalty", "+2", [2]],
    ["part of a scramble, ignoring case and doubled spaces", "l d2", [2]],
    ["part of a scramble with a prime", "R2 U'", [3, 1]],
    ["part of a comment", "pll", [2]],
    ["a day", "2026-12-16", [6, 5, 4, 3]],
    ["a day and part of the time", "2026-12-16 19:3", [4, 3]],
  ])("finds %s", (_, query, expected) => {
    expect(shown(query)).toEqual(expected);
  });

  it("sorts fastest first, with DNFs last and the newer solve first on a tie", () => {
    expect(shown("", "time")).toEqual([5, 6, 2, 1, 4, 3]);
  });

  it("sorts by an average, with missing averages last", () => {
    const sorted = shown("", "ao5");
    expect(sorted.slice(2)).toEqual([4, 3, 2, 1]); // no ao5 yet, newest first
    expect(sorted.slice(0, 2).sort()).toEqual([5, 6]);
  });

  it("searches and sorts together", () => {
    expect(shown("2026-12-16", "time")).toEqual([5, 6, 4, 3]);
  });
});
