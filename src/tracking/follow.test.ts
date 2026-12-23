import { scrambleToFacelets } from "../cube/cube";
import { parseMoves, recentre } from "../cube/moves";
import { followScramble, type ScrambleState } from "./follow";
import { simulateReadings, turnsByCentre } from "./simulate";

const SCRAMBLE = "R U2 F' L D2 B R' U L2 F";
const SOLVED = recentre(scrambleToFacelets(""));
const TOP_AND_BACK = [1, 0, 0, 0, 0, 1];

function follow(made: string, options: { scramble?: string; present?: number[]; wrong?: number } = {}) {
  const turns = turnsByCentre("", parseMoves(made), 1000, 400);
  const readings = simulateReadings({
    start: SOLVED,
    turns,
    end: (turns.at(-1)?.at ?? 0) + 4000,
    fps: 30,
    wrong: options.wrong ?? 0.05,
    hidden: 0.1,
    seed: 5,
    present: options.present ?? TOP_AND_BACK,
  });
  const follower = followScramble(options.scramble ?? SCRAMBLE);
  const states: ScrambleState[] = readings.map((reading) => follower.push(reading));
  return { last: states.at(-1)!, warned: states.some((s) => s.kind === "wrong") };
}

describe("followScramble", () => {
  it("follows a right scramble to its end with only the top and back in view, and never warns", () => {
    expect(follow(SCRAMBLE)).toEqual({ last: { kind: "following", done: 10, total: 10 }, warned: false });
  });

  it("counts the moves made so far", () => {
    expect(follow("R U2 F' L").last).toEqual({ kind: "following", done: 4, total: 10 });
  });

  it("accepts a half turn made as two quarters, and opposite faces turned in either order", () => {
    expect(follow("R U U F' L D' D' B R' U L2 F").warned).toBe(false);
    expect(follow("L' R U", { scramble: "R L' U" })).toEqual({
      last: { kind: "following", done: 3, total: 3 },
      warned: false,
    });
  });

  it.each([
    ["turned the wrong way", "R U2 F", { number: 3, expected: "F'", did: "F", fix: ["F2"], next: 3 }],
    ["the wrong face", "R U2 F' L U", { number: 5, expected: "D2", did: "U", fix: ["U'"], next: 4 }],
    ["left out", "R U2 F' D2 B", { number: 4, expected: "L", did: null, fix: ["B'", "D2", "L"], next: 4 }],
    ["made after the end", `${SCRAMBLE} R`, { number: 11, expected: null, did: "R", fix: ["R'"], next: 10 }],
  ])("names a move %s, with only the top and back in view, and the moves that fix it", (_, made, slip) => {
    expect(follow(made).last).toEqual({ kind: "wrong", slip });
  });

  it("offers no fix once undoing would take more than four moves", () => {
    const { last } = follow("R U2 F L D2 B R' U L2 F");
    expect(last).toEqual({ kind: "wrong", slip: { number: 3, expected: "F'", did: "F", fix: null, next: 3 } });
  });

  it("follows on after a warning was fixed", () => {
    const turns = turnsByCentre("", parseMoves("R U2 F F2 L D2 B R' U L2 F"), 1000, 400);
    const late = turns.map((turn, i) => ({ ...turn, at: turn.at + (i >= 3 ? 4000 : 0) }));
    const follower = followScramble(SCRAMBLE);
    const kinds = simulateReadings({
      start: SOLVED,
      turns: late,
      end: late.at(-1)!.at + 4000,
      fps: 30,
      wrong: 0,
      hidden: 0,
      seed: 5,
      present: TOP_AND_BACK,
    }).map((reading) => follower.push(reading));
    expect(kinds.some((s) => s.kind === "wrong")).toBe(true);
    expect(kinds.at(-1)).toEqual({ kind: "following", done: 10, total: 10 });
  });

  it("is unsure when the cube did not start solved", () => {
    const follower = followScramble(SCRAMBLE);
    const start = recentre(scrambleToFacelets("B2 D' R F2 U' L2 B D R2 F'"));
    const states = simulateReadings({ start, turns: [], end: 3000, fps: 30, wrong: 0, hidden: 0, seed: 5 }).map((r) =>
      follower.push(r),
    );
    expect(states.at(-1)).toEqual({ kind: "unsure" });
  });
});
