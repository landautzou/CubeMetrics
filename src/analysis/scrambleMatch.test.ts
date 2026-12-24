import type { AnalysisRecord } from "../storage/solveStore";
import { compareEdit, readScramble, startedRight } from "./scrambleMatch";

const record = (given: Partial<AnalysisRecord>): AnalysisRecord => ({
  id: 1,
  solveStart: 0,
  inspectionStart: null,
  ms: 1000,
  penalty: "OK",
  videoStart: null,
  outcome: "full",
  reason: null,
  read: null,
  colour: null,
  hold: [],
  moves: [
    { move: "U'", at: 200 },
    { move: "R'", at: 600 },
  ],
  steps: [],
  ending: "solved",
  ...given,
});

describe("readScramble", () => {
  it("tidies a written scramble", () => {
    expect(readScramble("  R  U’ F2' ")).toEqual({ ok: true, scramble: "R U' F2" });
  });

  it.each([
    ["", "Type a scramble."],
    ["R U Q", '"Q" is not a move.'],
    ["R x U", '"x" is not a face turn.'],
    ["R Rw", '"Rw" is not a face turn.'],
  ])("refuses %j", (text, problem) => {
    expect(readScramble(text)).toEqual({ ok: false, problem });
  });
});

describe("compareEdit", () => {
  it("agrees with the video when the moves end solved from the edited scramble", () => {
    expect(compareEdit("R", "R U", record({}))).toBe("solved");
  });

  it("follows the moves from how the cube was held", () => {
    const moves = [
      { move: "B'", at: 200 },
      { move: "R'", at: 600 },
    ];
    expect(compareEdit("R", "R U", record({ hold: ["x"], moves }))).toBe("solved");
  });

  it("does not count a turn made after the timer stopped", () => {
    const moves = [...record({}).moves, { move: "F" as const, at: 1300 }];
    expect(compareEdit("R", "R U", record({ moves }))).toBe("solved");
  });

  it("does not match when the video ends solved and the edit does not", () => {
    expect(compareEdit("R U", "R U2", record({}))).toBe("mismatch");
  });

  it.each(["+2", "DNF"] as const)("matches %s only when the edit starts from the cube the camera saw", (ending) => {
    const seen = record({ ending, start: "R U F" });
    expect(compareEdit("D", "R U F", seen)).toBe(ending);
    expect(compareEdit("D", "R U F2 F'", seen)).toBe(ending);
    expect(compareEdit("D", "R U", seen)).toBe("mismatch");
    expect(compareEdit("R U F", "R U F2 F'", record({ ending }))).toBe(ending);
  });

  it.each([
    ["the ending was unsure", record({ ending: "unsure" })],
    ["the ending was never judged", { ...record({}), ending: undefined } as unknown as AnalysisRecord],
    ["the camera lost the solve partway", record({ outcome: "partial" })],
    ["the analysis failed", record({ outcome: "failed", moves: [] })],
    ["there is no analysis", null],
  ])("can't compare when %s", (_, seen) => {
    expect(compareEdit("R", "R U", seen)).toBe("unknown");
  });
});

describe("compareEdit, when the start of the solve was not seen", () => {
  it.each(["solved", "+2", "DNF"] as const)("cannot tell whether an edit fits a solve that ended %s", (ending) => {
    const seen = record({ ending, start: "R U", gaps: [{ from: 0, to: 100 }] });
    expect(compareEdit("F R U", "F R U2", seen)).toBe("unknown");
    expect(compareEdit("F R U", "R U", seen)).toBe("unknown");
  });
});

describe("startedRight", () => {
  it.each([
    ["the solve fits its scramble to a solved cube", record({}), true],
    ["the start had to be worked back", record({ start: "R" }), false],
    ["the start was not seen", record({ start: "R", gaps: [{ from: 0, to: 100 }] }), null],
    ["the ending was unsure", record({ ending: "unsure" }), null],
    ["the analysis failed", record({ outcome: "failed" }), null],
  ])("when %s", (_, seen, right) => {
    expect(startedRight(seen)).toBe(right);
  });
});
