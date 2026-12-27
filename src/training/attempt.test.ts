import { analysisFor } from "../storage/library";
import type { AnalysisRecord } from "../storage/solveStore";
import { NOT_REACHED, WRONG_START, compared, meanMs, seenIn, type Attempt } from "./attempt";

const base = analysisFor({ id: 1, ms: 2500, penalty: "OK" }, 10_000, null);
const read: AnalysisRecord = {
  ...base,
  outcome: "full",
  moves: [
    { move: "y", at: 300 },
    { move: "R", at: 600 },
    { move: "U", at: 1500 },
    { move: "U", at: 2400 },
  ],
  steps: [{ name: "oll", start: 0, first: 600, end: 1500, case: "OLL 27", whole: null }],
};
const attempt = (seen: Attempt["seen"], ms = 2500): Attempt => ({ id: 1, key: "OLL 27", ms, moves: "R U R'", seen });
const inSolves = { look: 700, turn: 1000, count: 4 };

describe("a try", () => {
  it("compares its turning with the turning in solves, without the recognition", () => {
    const seen = seenIn(read);
    expect(seen).toEqual({ kind: "read", look: 600, turn: 900, moves: ["y", "R", "U"] });
    expect(compared(attempt(seen), inSolves)).toEqual({ what: "turning", ms: 900, solves: 1000, difference: -100 });
  });

  it("compares the timer's time when no camera watched, and says it is the whole time", () => {
    expect(compared(attempt({ kind: "none" }), inSolves)).toMatchObject({ what: "time", ms: 2500, difference: 1500 });
  });

  it("compares nothing that was not read, still being read, or never met in a solve", () => {
    expect(compared(attempt({ kind: "reading" }), inSolves)).toBeNull();
    expect(compared(attempt({ kind: "unread", reason: NOT_REACHED }), inSolves)).toBeNull();
    expect(compared(attempt(seenIn(read)), undefined)).toBeNull();
  });

  it("says why it could not be read", () => {
    expect(seenIn({ ...read, outcome: "failed", reason: "No turn was seen." })).toMatchObject({
      reason: "No turn was seen.",
    });
    expect(seenIn({ ...read, start: "R U" })).toMatchObject({ reason: WRONG_START });
    expect(seenIn({ ...read, steps: [] })).toEqual({
      kind: "unread",
      reason: NOT_REACHED,
      moves: ["y", "R", "U", "U"],
    });
  });

  it("leaves a try that did not reach the step out of the mean", () => {
    expect(meanMs([])).toBeNull();
    expect(meanMs([attempt({ kind: "none" }, 2000), attempt({ kind: "unread", reason: "too dark" }, 3000)])).toBe(2500);
    expect(meanMs([attempt({ kind: "none" }, 2000), attempt({ kind: "unread", reason: NOT_REACHED }, 300)])).toBe(2000);
  });
});
