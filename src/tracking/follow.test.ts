import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre } from "../cube/moves";
import { followScramble, type ScrambleState } from "./follow";
import { unpackClip } from "./readings";
import { simulateReadings, turnsByCentre } from "./simulate";
import scramble71Wrong from "../fixtures/readings/scramble-71-wrong.json";
import solve80DimEnd from "../fixtures/readings/solve-80-dim-end.json";

const SCRAMBLE = "R U2 F' L D2 B R' U L2 F";
const SOLVED = recentre(scrambleToFacelets(""));
const TOP_AND_BACK = [1, 0, 0, 0, 0, 1];
const THREE_FACES = [1, 1, 0, 0, 0, 1];

interface Played {
  scramble?: string;
  present?: number[];
  wrong?: number;
  pause?: { after: number; ms: number };
  unseen?: [number, number];
  covered?: [number, number];
}

function follow(made: string, options: Played = {}) {
  const { pause, unseen, covered } = options;
  const turns = turnsByCentre("", parseMoves(made), 1000, 400).map((turn, i) =>
    pause && i >= pause.after ? { ...turn, at: turn.at + pause.ms } : turn,
  );
  const readings = simulateReadings({
    start: SOLVED,
    turns,
    end: (turns.at(-1)?.at ?? 0) + 4000,
    fps: 30,
    wrong: options.wrong ?? 0.05,
    hidden: 0.1,
    seed: 5,
    present: options.present ?? TOP_AND_BACK,
    gaps: unseen ? [unseen] : [],
  });
  const follower = followScramble(options.scramble ?? SCRAMBLE);
  const states: ScrambleState[] = readings.map((reading) => {
    const hidden = covered && reading.at >= covered[0] && reading.at < covered[1];
    return follower.push(hidden ? { ...reading, present: new Float32Array(6).fill(0.02) } : reading);
  });
  const kinds = states.map((s) => s.kind).filter((kind, i, all) => kind !== all[i - 1]);
  return { last: states.at(-1)!, warned: kinds.includes("wrong"), kinds };
}

describe("followScramble", () => {
  it("follows a right scramble to its end with only the top and back in view, and never warns", () => {
    expect(follow(SCRAMBLE)).toMatchObject({ last: { kind: "following", done: 10, total: 10 }, warned: false });
  });

  it("counts the moves made so far", () => {
    expect(follow("R U2 F' L").last).toEqual({ kind: "following", done: 4, total: 10 });
  });

  it("accepts a half turn made as two quarters, and opposite faces turned in either order", () => {
    expect(follow("R U U F' L D' D' B R' U L2 F").warned).toBe(false);
    expect(follow("L' R U", { scramble: "R L' U" })).toMatchObject({
      last: { kind: "following", done: 3, total: 3 },
      warned: false,
    });
  });

  it.each([
    ["turned the wrong way", "R U2 F", { number: 3, expected: "F'", did: "F", fix: ["F2"], next: 3, made: "R U2 F" }],
    [
      "the wrong face",
      "R U2 F' L U",
      { number: 5, expected: "D2", did: "U", fix: ["U'"], next: 4, made: "R U2 F' L U" },
    ],
    [
      "left out",
      "R U2 F' D2 B",
      { number: 4, expected: "L", did: null, fix: ["B'", "D2", "L"], next: 4, made: "R U2 F' D2 B" },
    ],
    [
      "made after the end",
      `${SCRAMBLE} R`,
      { number: 11, expected: null, did: "R", fix: ["R'"], next: 10, made: `${SCRAMBLE} R` },
    ],
  ])("names a move %s, with only the top and back in view, and the moves that fix it", (_, made, slip) => {
    expect(follow(made).last).toEqual({ kind: "wrong", slip: { ...slip, made: slip.made.split(" ") } });
  });

  it("lists every move back however late the slip is noticed", () => {
    const made = "R U2 F L D2 B R' U L2 F";
    expect(follow(made).last).toMatchObject({
      kind: "wrong",
      slip: { number: 3, fix: "F' L2 U' R B' D2 L' F2".split(" "), next: 3, made: made.split(" ") },
    });
  });

  it("keeps up with ten wrong moves in a row that have nothing to do with the scramble", () => {
    const made = "R U2 B D' R2 F U' L F2 D R' B2";
    expect(follow(made, { present: THREE_FACES }).last).toMatchObject({
      kind: "wrong",
      slip: { number: 3, next: 2, made: made.split(" ") },
    });
  });

  it.each([4, 5, 8])("follows a long scramble typed in by hand, %i times the usual test one", (times) => {
    const scramble = Array(times).fill(SCRAMBLE).join(" ");
    expect(follow(scramble, { scramble })).toMatchObject({
      last: { kind: "following", done: times * 10, total: times * 10 },
      warned: false,
    });
  });

  it.each([4, 5])("keeps up with ten wrong moves in a row in a long scramble, %i times the usual one", (times) => {
    const scramble = Array(times).fill(SCRAMBLE).join(" ");
    const made = `${SCRAMBLE} R U2 B D' R2 F U' L F2 D R' B2`;
    expect(follow(made, { scramble, present: THREE_FACES }).last).toMatchObject({
      kind: "wrong",
      slip: { number: 13, next: 12, made: made.split(" ") },
    });
  });

  it("keeps the moves really made through a second slip further on", () => {
    const made = "R U2 F L D2 B R U L2 F";
    expect(follow(made).last).toMatchObject({ kind: "wrong", slip: { number: 3, made: made.split(" ") } });
  });

  it("finds the cube again after three wrong turns made out of view", () => {
    const made = "R U2 F U D' R B2";
    const turns = turnsByCentre("", parseMoves(made), 1000, 400).map((turn, i) => ({
      ...turn,
      at: turn.at + (i >= 3 ? 2000 : 0),
    }));
    const follower = followScramble(SCRAMBLE);
    const states = simulateReadings({
      start: SOLVED,
      turns,
      end: 9000,
      fps: 30,
      wrong: 0.05,
      hidden: 0.1,
      seed: 5,
      gaps: [[turns[4]!.at - 100, turns[6]!.at + 100]],
      present: THREE_FACES,
    }).map((reading) => follower.push(reading));
    expect(states.at(-1)).toMatchObject({ kind: "wrong", slip: { number: 3, made: made.split(" ") } });
  });

  const seen = (start: string, moves: string, from: number, end: number, blur = 0) =>
    simulateReadings({
      start,
      turns: turnsByCentre("", parseMoves(moves), 1000, 400),
      end,
      fps: 30,
      wrong: blur,
      hidden: blur,
      seed: 5,
      present: TOP_AND_BACK,
    }).map((reading) => ({ ...reading, at: reading.at + from }));

  it("says it lost track once a wrong cube in view fits nothing it can reach", () => {
    const far = recentre(scrambleToFacelets("B2 D' R F2 U' L2 B D R2 F' U R2 D2 L"));
    const follower = followScramble(SCRAMBLE);
    const states = [...seen(SOLVED, "R U2 F", 0, 5000), ...seen(far, "", 5100, 6000)].map((r) => follower.push(r));
    expect(states.some((s) => s.kind === "wrong")).toBe(true);
    expect(states.at(-1)).toEqual({ kind: "lost" });
  });

  const unreadable = (from: number, ms: number) =>
    seen(recentre(scrambleToFacelets("B2 D' R F2 U' L2 B D R2 F' U R2 D2 L")), "", from, ms).map((reading) => ({
      ...reading,
      stickers: reading.stickers.map((chance) => chance / 2 + 1 / 14),
    }));

  it("says the scramble is wrong when a finished cube is clearly seen with stickers that do not match it", () => {
    const { readings, scramble } = unpackClip(scramble71Wrong);
    const follower = followScramble(scramble);
    const kinds = readings.map((reading) => follower.push(reading).kind);
    expect(kinds).toContain("following");
    expect(kinds.at(-1)).toBe("lost");
  }, 60_000);

  it("does not call a scramble wrong while the cube matches it", () => {
    const { readings, scramble } = unpackClip(solve80DimEnd);
    const follower = followScramble(scramble);
    const states = readings.filter((r) => r.at < 1900).map((reading) => follower.push(reading));
    expect(states.map((s) => s.kind)).not.toContain("lost");
    expect(states.some((s) => s.kind === "following" && s.done === s.total)).toBe(true);
  }, 60_000);

  it("does not say it lost track because hands or blur make the cube hard to read", () => {
    const follower = followScramble(SCRAMBLE);
    const wrong = recentre(scrambleToFacelets("R U2 F"));
    const states = [...seen(SOLVED, "R U2 F", 0, 5000), ...unreadable(5100, 8000), ...seen(wrong, "", 13200, 3000)].map(
      (r) => follower.push(r),
    );
    expect(states.some((s) => s.kind === "lost")).toBe(false);
    expect(states.at(-1)).toMatchObject({ kind: "wrong", slip: { number: 3, fix: ["F2"] } });
  });

  it("follows from the start again once a lost cube has been solved", () => {
    const far = recentre(scrambleToFacelets("B2 D' R F2 U' L2 B D R2 F' U R2 D2 L"));
    const follower = followScramble(SCRAMBLE);
    const lost = [...seen(SOLVED, "R U2 F", 0, 5000), ...seen(far, "", 5100, 6000)].map((r) => follower.push(r));
    const again = seen(SOLVED, SCRAMBLE, 11200, 8000).map((r) => follower.push(r));
    expect(lost.at(-1)).toEqual({ kind: "lost" });
    expect(again.at(-1)).toEqual({ kind: "following", done: 10, total: 10 });
  });

  it("lists the same moves again once the cube has been turned about and held still", () => {
    const far = recentre(scrambleToFacelets("B2 D' R F2 U' L2 B D R2 F' U R2 D2 L"));
    const wrong = recentre(scrambleToFacelets("R U2 F"));
    const follower = followScramble(SCRAMBLE);
    const states = [
      ...seen(SOLVED, "R U2 F", 0, 5000),
      ...seen(far, "", 5100, 4500),
      ...seen(wrong, "", 9700, 4000, 0.2),
    ].map((r) => follower.push(r));
    expect(states.some((s) => s.kind === "lost")).toBe(true);
    expect(states.at(-1)).toMatchObject({ kind: "wrong", slip: { number: 3, made: ["R", "U2", "F"] } });
  });

  it("does not warn about a cube still one turn from solved when the scramble appears", () => {
    const follower = followScramble(SCRAMBLE);
    const states = seen(recentre(scrambleToFacelets("D'")), "", 0, 5000).map((r) => follower.push(r));
    expect(states.some((s) => s.kind === "wrong")).toBe(false);
  });

  it("keeps up for as long as the cube is played with", () => {
    const faces = ["R", "U", "F", "L", "D", "B"];
    const made = Array.from({ length: 80 }, (_, i) => faces[(i * 5 + Math.floor(i / 6)) % 6]!);
    const { last } = follow(["R", "U2", ...made].join(" "), { present: THREE_FACES, wrong: 0 });
    expect(last).toMatchObject({ kind: "wrong", slip: { number: 3 } });
  });

  const DONE = { kind: "following", done: 10, total: 10 };

  it("is unsure while hands cover the cube, never warns, and follows on from where it was", () => {
    const { last, kinds } = follow(SCRAMBLE, { pause: { after: 4, ms: 3000 }, covered: [2400, 5000] });
    expect(kinds).toEqual(["following", "unsure", "following"]);
    expect(last).toEqual(DONE);
  });

  it("catches up with right turns made out of view, without a warning", () => {
    expect(follow(SCRAMBLE, { unseen: [2500, 3700] })).toMatchObject({ last: DONE, warned: false });
  });

  it("names a wrong turn made out of view", () => {
    expect(follow("R U2 F' L U", { unseen: [2450, 2900] }).last).toMatchObject({
      kind: "wrong",
      slip: { number: 5, expected: "D2", did: "U", fix: ["U'"] },
    });
  });

  it("does not warn about a wrong turn undone at once", () => {
    expect(follow("R U2 F' L U U' D2 B R' U L2 F")).toMatchObject({ last: DONE, warned: false });
  });

  it("takes the warning back once a wrong turn is undone, even if that was out of view", () => {
    const pause = { after: 5, ms: 3000 };
    const made = "R U2 F' L U U' D2 B R' U L2 F";
    for (const unseen of [undefined, [5900, 6300] as [number, number]]) {
      const { last, kinds } = follow(made, { pause, unseen });
      expect(kinds).toEqual(["following", "wrong", "following"]);
      expect(last).toEqual(DONE);
    }
  });

  it("lists two wrong turns to undo, last one first, and follows on once both are", () => {
    expect(follow("R U2 F' L U R").last).toEqual({
      kind: "wrong",
      slip: {
        number: 5,
        expected: "D2",
        did: "U",
        fix: ["R'", "U'"],
        next: 4,
        made: ["R", "U2", "F'", "L", "U", "R"],
      },
    });
    const fixed = follow("R U2 F' L U R R' U' D2 B R' U L2 F", { pause: { after: 6, ms: 4000 } });
    expect(fixed).toMatchObject({ last: DONE, warned: true });
  });

  it.each([
    ["a middle slice", "R U2 F' M", ["R'", "L"], ["R", "L'"]],
    ["a wide turn", "R U2 F' l", ["R'"], ["R"]],
  ])("undoes %s made instead of a face turn with the face turns it amounts to", (_, played, undo, turned) => {
    const { last } = follow(played);
    if (last.kind !== "wrong") throw new Error(`the follower says ${last.kind}`);
    expect(last.slip.number).toBe(4);
    expect(last.slip.made.slice(0, 3)).toEqual(["R", "U2", "F'"]);
    expect(last.slip.made.slice(3).sort()).toEqual([...turned].sort());
    const back = applyMoves(scrambleToFacelets(""), [...last.slip.made, ...last.slip.fix]);
    const next = parseMoves(SCRAMBLE).slice(0, last.slip.next);
    expect(back).toBe(applyMoves(scrambleToFacelets(""), next));
    expect(undo.length).toBe(turned.length);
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
