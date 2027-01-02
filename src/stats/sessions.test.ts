import type { Solve } from "./stats";
import { inSession, sessionName, sessionOf, sessionsIn, withSession } from "./sessions";

const solve = (ms: number, session?: string): Solve => ({
  ms,
  penalty: "OK",
  scramble: "R",
  date: ms,
  ...(session ? { session } : {}),
});

describe("sessions", () => {
  const solves = [solve(1), solve(2, "One-handed"), solve(3), solve(4, "One-handed"), solve(5, "Slow")];

  it("lists them with their number of solves, and the open one even when it is empty", () => {
    expect(sessionsIn(solves, "New")).toEqual([
      { name: "Main", count: 2 },
      { name: "One-handed", count: 2 },
      { name: "Slow", count: 1 },
      { name: "New", count: 0 },
    ]);
    expect(sessionsIn([], "Main")).toEqual([{ name: "Main", count: 0 }]);
  });

  it("leaves out an empty Main once everything is elsewhere", () => {
    expect(sessionsIn([solve(1, "Slow")], "Slow")).toEqual([{ name: "Slow", count: 1 }]);
  });

  it("moves a solve out of and back into Main without leaving a trace", () => {
    const moved = withSession(solve(1), "Slow");
    expect(sessionOf(moved)).toBe("Slow");
    expect(inSession([moved], "Main")).toEqual([]);
    expect(withSession(moved, "Main")).toEqual(solve(1));
  });

  it("tidies a typed name", () => {
    expect(sessionName("  one   handed ")).toBe("one handed");
    expect(sessionName(" \n ")).toBe("");
    expect(sessionName("x".repeat(60))).toHaveLength(40);
  });
});
