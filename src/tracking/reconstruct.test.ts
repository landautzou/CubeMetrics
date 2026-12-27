import { CAMERA } from "./naming";
import { findTurns, reconstructSolve, streamTurns, turnErrors } from "./reconstruct";
import { unpackClip, type Reading } from "./readings";
import { simulateMoves, simulateReadings, turnsByCentre } from "./simulate";
import { SETTINGS, frameFits, search, stateKey, tidyTurns, type FaceTurn } from "./search";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre, type Move } from "../cube/moves";
import solve1 from "../fixtures/readings/solve-1.json";
import solve2 from "../fixtures/readings/solve-2.json";
import solve3at60 from "../fixtures/readings/solve-3-60.json";
import solve9 from "../fixtures/readings/solve-9.json";
import solve7Start from "../fixtures/readings/solve-7-start.json";
import solve71OtherStart from "../fixtures/readings/solve-71-other-start.json";
import solve80DimEnd from "../fixtures/readings/solve-80-dim-end.json";
import solvePoorStart from "../fixtures/readings/solve-poor-start.json";
import solveUnknownStart from "../fixtures/readings/solve-unknown-start.json";

const clip2 = unpackClip(solve2);
const SOLVE_SCRAMBLE = clip2.scramble;
const SOLVE_TURNS = turnsByCentre(SOLVE_SCRAMBLE, [...clip2.startHold, ...clip2.moves]);
const SOLVE_READINGS = simulateReadings({
  start: recentre(scrambleToFacelets(SOLVE_SCRAMBLE)),
  turns: SOLVE_TURNS,
  end: SOLVE_TURNS.at(-1)!.at + 1000,
  fps: 30,
  wrong: 0.05,
  hidden: 0.1,
  seed: 4,
});

const blindFrom = (readings: Reading[], from: number): Reading[] =>
  readings.map((r) => (r.at < from ? r : { ...r, present: new Float32Array(6) }));

const covered = (readings: Reading[], from: number, to: number): Reading[] =>
  readings.map((r) => (r.at < from || r.at >= to ? r : { ...r, present: new Float32Array(6) }));

describe("findTurns", () => {
  it("joins both ends of a simulated solve that ends solved", () => {
    const found = findTurns(SOLVE_READINGS, SOLVE_SCRAMBLE, { expectSolved: true });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, SOLVE_TURNS)).toBe(0);
  });

  it("gives joined turns the time of the frame after them", () => {
    const found = tidyTurns(findTurns(SOLVE_READINGS, SOLVE_SCRAMBLE, { expectSolved: true }).turns);
    const truth = tidyTurns(SOLVE_TURNS);
    const late = found.filter((turn, i) => Math.abs(turn.at - truth[i]!.at) > 150);
    expect(late).toEqual([]);
  });

  it("does not force an ending on a solve that was cut short", () => {
    const cut = clip2.readings.filter((r) => r.at < clip2.readings.at(-1)!.at - 5000);
    expect(findTurns(cut, clip2.scramble, { expectSolved: true }).outcome.kind).not.toBe("full");
  }, 60_000);

  it.each([1, 2, 3])(
    "does not call a solve full when the video stops %i turns before solved",
    (short) => {
      const { turns } = findTurns(clip2.readings, clip2.scramble, { expectSolved: true });
      const stop = tidyTurns(turns).at(-short)!.at - 100;
      const cut = clip2.readings.filter((r) => r.at < stop);
      expect(findTurns(cut, clip2.scramble, { expectSolved: true }).outcome.kind).not.toBe("full");
    },
    120_000,
  );

  it("says a scramble missing its last move does not fit", () => {
    const missing = parseMoves(clip2.scramble).slice(0, -1).join(" ");
    expect(findTurns(clip2.readings, missing, { expectSolved: true }).outcome.kind).toBe("noFit");
  }, 60_000);

  it.each([
    ["solve-1", solve1],
    ["solve-2", solve2],
  ])(
    "says the wrong scramble does not fit %s",
    (_, raw) => {
      const clip = unpackClip(raw);
      const found = findTurns(clip.readings, "R U F2 D' L B2 U' R2", { expectSolved: true });
      expect(found.outcome.kind).toBe("noFit");
      expect(found.turns).toEqual([]);
    },
    60_000,
  );

  it("keeps the part before the picture is lost", () => {
    const found = findTurns(blindFrom(SOLVE_READINGS, 9000), SOLVE_SCRAMBLE, { expectSolved: false });
    expect(found.outcome.kind).toBe("partial");
    expect(found.outcome.kind === "partial" && Math.abs(found.outcome.until - 9000)).toBeLessThanOrEqual(1000);
    expect(found.turns.filter((t) => t.at > 9000)).toEqual([]);
  });

  it.each([true, false])(
    "carries on after a second with the cube covered, and says when it was not seen (ends solved: %s)",
    (expectSolved) => {
      const found = findTurns(covered(SOLVE_READINGS, 9000, 10_000), SOLVE_SCRAMBLE, { expectSolved });
      expect(found.outcome).toEqual({ kind: "full" });
      expect(turnErrors(found.turns, SOLVE_TURNS)).toBe(0);
      expect(found.gaps).toHaveLength(1);
      expect(Math.abs(found.gaps![0]!.from - 9000)).toBeLessThanOrEqual(500);
      expect(Math.abs(found.gaps![0]!.to - 10_000)).toBeLessThanOrEqual(500);
    },
  );

  it("names every stretch it did not see", () => {
    const twice = covered(covered(SOLVE_READINGS, 5000, 6000), 12_000, 13_000);
    const found = findTurns(twice, SOLVE_SCRAMBLE, { expectSolved: false });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(found.gaps).toHaveLength(2);
  });

  it("stops at the last stretch it did not see when what follows does not fit", () => {
    const lost = blindFrom(covered(SOLVE_READINGS, 5000, 6000), 12_000);
    const found = findTurns(lost, SOLVE_SCRAMBLE, { expectSolved: false });
    expect(found.outcome.kind).toBe("partial");
    expect(found.outcome.kind === "partial" && Math.abs(found.outcome.until - 12_000)).toBeLessThanOrEqual(1000);
    expect(found.gaps).toHaveLength(1);
  });

  it("names no gap in a solve seen all the way through", () => {
    expect(findTurns(SOLVE_READINGS, SOLVE_SCRAMBLE, { expectSolved: true }).gaps).toBeUndefined();
  });

  it("recovers a solve the forward search alone loses", () => {
    const clip = unpackClip(solve9);
    const found = findTurns(clip.readings, clip.scramble, { expectSolved: true });
    expect(found.outcome).toEqual({ kind: "full" });
  }, 120_000);

  it("counts turn errors as the edit distance between tidied turns", () => {
    const of = (moves: string) => turnsByCentre("", parseMoves(moves));
    expect(turnErrors(of("R U R'"), of("R U R'"))).toBe(0);
    expect(turnErrors(of("R U U' R"), of("R2"))).toBe(0);
    expect(turnErrors(of("R U F"), of("R F"))).toBe(1);
    expect(turnErrors(of("R U"), of("R U'"))).toBe(1);
  });
});

describe("a solve that does not start from its scramble", () => {
  const clip = unpackClip(solve3at60);
  const truth = solve3at60.turns as FaceTurn[];
  const slipped = parseMoves(clip.scramble)
    .map((move, i) => (i === 9 ? (move.endsWith("'") ? move[0]! : `${move[0]}'`) : move))
    .join(" ");
  const find = (readings: readonly Reading[], scramble: string) =>
    findTurns(readings, scramble, { expectSolved: true, anyStart: true });

  it("is read back from solved, and says where the cube really started", () => {
    const found = find(clip.readings, slipped);
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, truth)).toBe(0);
    expect(scrambleToFacelets(found.start!)).toBe(scrambleToFacelets(clip.scramble));
  }, 60_000);

  it("is read back from solved when its turns fit the scramble only in part", () => {
    const clip = unpackClip(solve71OtherStart);
    const found = findTurns(clip.readings, clip.scramble, { expectSolved: true, anyStart: true });
    expect(found.outcome).toEqual({ kind: "full" });
    const before = clip.readings.filter((r) => r.at < found.turns[0]!.at - 100);
    const fit = (scramble: string) =>
      frameFits(before, recentre(scrambleToFacelets(scramble)), []).reduce((sum, f) => sum + f.score, 0);
    expect(fit(found.start!)).toBeGreaterThan(1.5 * fit(clip.scramble));
  }, 120_000);

  it("is followed from the cube that was really there when one scramble turn went wrong, however it ends", () => {
    const made = tidyTurns(truth);
    const until = made.at(-12)!.at - 50;
    const stream = streamTurns(slipped, { anyStart: true });
    for (const reading of clip.readings.filter((r) => r.at < until)) stream.push(reading);
    const shown = made.filter((turn) => turn.at < until);
    expect(turnErrors(stream.sofar(), shown)).toBe(0);
    expect(scrambleToFacelets(stream.scramble())).toBe(scrambleToFacelets(clip.scramble));
    const found = stream.finish({ ending: "DNF" });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, shown)).toBe(0);
    expect(scrambleToFacelets(found.start!)).toBe(scrambleToFacelets(clip.scramble));
  }, 60_000);

  it("is not looked for when the scramble has to be right", () => {
    const stream = streamTurns(slipped);
    for (const reading of clip.readings.slice(0, 60)) stream.push(reading);
    expect(stream.scramble()).toBe(slipped);
  });

  it("starts from the scramble when the cube is seen poorly until the first turn", () => {
    const clip = unpackClip(solvePoorStart);
    const found = find(clip.readings, clip.scramble);
    expect(found.outcome).toEqual({ kind: "full" });
    expect(found.start).toBeUndefined();
    expect(turnErrors(found.turns, solvePoorStart.turns as FaceTurn[])).toBe(0);
  }, 120_000);

  it("does not make up the turns before the cube is seen well when the scramble is not met either", () => {
    const clip = unpackClip(solveUnknownStart);
    const found = find(clip.readings, clip.scramble);
    expect(found.seenFrom).toBeGreaterThan(8000);
    expect(found.gaps![0]).toEqual({ from: clip.readings[0]!.at, to: found.seenFrom });
    const later = (solveUnknownStart.turns as FaceTurn[]).filter((t) => t.at > found.seenFrom!);
    expect(turnErrors(found.turns, later)).toBe(0);
  }, 120_000);

  it("keeps a first turn made just after the timer was armed when the scramble is right", () => {
    const early = tidyTurns(truth)[0]!.at - 100;
    const found = find(
      clip.readings.filter((r) => r.at >= early),
      clip.scramble,
    );
    expect(found.outcome).toEqual({ kind: "full" });
    expect(found.start).toBeUndefined();
    expect(turnErrors(found.turns, truth)).toBe(0);
  }, 60_000);

  it("does not invent turns to solved when the cube is not left solved either", () => {
    const scramble = "F R U' R' U R U R2 F' R U R U' R' U' R U2 R' U' R U' R'";
    const solution = parseMoves("R U R' U R U2 R' U R U R' U' R' F R2 U' R' U' R U R' F'");
    const turns = turnsByCentre(scramble, solution).slice(0, -4);
    const readings = simulateReadings({
      start: recentre(scrambleToFacelets(scramble)),
      turns,
      end: turns.at(-1)!.at + 1000,
      fps: 30,
      wrong: 0.05,
      hidden: 0.1,
      seed: 3,
      present: [1, 1, 0, 0, 0, 0],
    });
    const settings = { ...SETTINGS, beam: 200 };
    const found = findTurns(readings, "R U F2 D' L B2 U' R2", { expectSolved: true, anyStart: true, settings });
    expect(found.outcome.kind).toBe("noFit");
  }, 60_000);
});

describe("a fast burst of turns", () => {
  it("keeps the right reading through three turns in 80 ms, where 400 guesses lost it", () => {
    const clip = unpackClip(solve7Start);
    const found = findTurns(clip.readings, clip.scramble, { expectSolved: false });
    expect(found.outcome.kind).toBe("full");
    const faces = found.turns.slice(0, 17).map((t) => t.face + (t.quarters === 1 ? "" : t.quarters === 2 ? "2" : "'"));
    expect(faces.join(" ")).toBe("D' L F R D' L' B' B' U' U L' D L D' B B' R'");
  });
});

describe("a burst of turns behind the hands", { timeout: 60_000 }, () => {
  const scramble = "R U2 F' L D2 B R' U L2 F D' R2";
  const solution = parseMoves("R2 D F' L2 U' R B' D2 L' F U2 R'");
  const burst = (hidden: number, fps: number) => {
    const from = 2200;
    const turns = turnsByCentre(scramble, solution).map((turn, i) => {
      if (i < 3) return { ...turn, at: 1000 + i * 400 };
      const quick = Math.min(i - 3, hidden) * 50;
      return { ...turn, at: from + quick + 400 * Math.max(0, i - 2 - hidden) };
    });
    const readings = simulateReadings({
      start: recentre(scrambleToFacelets(scramble)),
      turns,
      end: turns.at(-1)!.at + 1000,
      fps,
      wrong: 0.05,
      hidden: 0.1,
      seed: 5,
      present: [1, 0, 0, 0, 0, 1],
    });
    return { turns, readings: covered(readings, from - 60, from + hidden * 50 + 20) };
  };

  it.each([30, 60])("finds six turns made in 0.3 s while the cube was hidden, at %i frames a second", (fps) => {
    const { turns, readings } = burst(6, fps);
    const found = findTurns(readings, scramble, { expectSolved: true });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, turns)).toBe(0);
  });

  it("does not make up turns when too many were hidden to be sure of them", () => {
    const { readings } = burst(9, 30);
    expect(findTurns(readings, scramble, { expectSolved: true }).outcome.kind).not.toBe("full");
  });

  it.each([30, 60])("shows only the turns before the ones it lost, at %i frames a second", (fps) => {
    const { turns, readings } = burst(9, fps);
    const found = findTurns(readings, scramble, { expectSolved: true });
    if (found.outcome.kind !== "partial") throw new Error(found.outcome.kind);
    const { until } = found.outcome;
    expect(until).toBeGreaterThan(1500);
    expect(until).toBeLessThan(2400);
    const seen = turns.filter((turn) => turn.at <= until);
    expect(seen.length).toBeGreaterThan(0);
    expect(turnErrors(found.turns, seen)).toBe(0);
  });
});

describe("streamTurns", () => {
  it("finds no turns in a single picture of a solved cube", () => {
    const [reading] = simulateReadings({
      start: recentre(scrambleToFacelets("")),
      turns: [],
      end: 10,
      fps: 30,
      wrong: 0,
      hidden: 0,
      seed: 1,
    });
    expect(findTurns([reading!], SOLVE_SCRAMBLE, { expectSolved: true }).turns).toEqual([]);
  });

  it("takes a solve one reading at a time and finds the same turns as the whole clip", () => {
    const clip = unpackClip(solve3at60);
    const stream = streamTurns(clip.scramble);
    for (const reading of clip.readings) stream.push(reading);
    const streamed = stream.finish({ ending: "solved" });
    expect(streamed).toEqual(findTurns(clip.readings, clip.scramble, { expectSolved: true }));
    expect(streamed.outcome).toEqual({ kind: "full" });
    expect(turnErrors(streamed.turns, solve3at60.turns as FaceTurn[])).toBe(0);
  }, 120_000);

  it("recovers the end of a solve from solved when a narrow forward search alone loses it", () => {
    const start = recentre(scrambleToFacelets(SOLVE_SCRAMBLE));
    const end = SOLVE_TURNS.at(-1)!.at + 1000;
    const readings = simulateReadings({ start, turns: SOLVE_TURNS, end, fps: 30, wrong: 0.05, hidden: 0.1, seed: 6 });
    const onlyBottom = readings.map((r) =>
      r.at >= end - 4000 && r.at < end - 1000 ? { ...r, present: Float32Array.from([0, 0, 0, 1, 0, 0]) } : r,
    );
    const solved = stateKey(recentre(scrambleToFacelets("")));
    const narrow = { ...SETTINGS, beam: 100 };
    for (const beam of [narrow.beam, narrow.beam * 2]) {
      expect(
        search(onlyBottom, start, { ...narrow, beam })
          .steps.at(-1)!
          .states.has(solved),
      ).toBe(false);
    }
    const found = findTurns(onlyBottom, SOLVE_SCRAMBLE, { expectSolved: true, settings: narrow });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, SOLVE_TURNS)).toBe(0);
  }, 60_000);
});

describe("finishing a solve by how it ended", () => {
  const solve = (short: number) => {
    const turns = SOLVE_TURNS.slice(0, SOLVE_TURNS.length - short);
    const readings = simulateReadings({
      start: recentre(scrambleToFacelets(SOLVE_SCRAMBLE)),
      turns,
      end: turns.at(-1)!.at + 200,
      fps: 30,
      wrong: 0.05,
      hidden: 0.1,
      seed: 4,
    });
    const stream = streamTurns(SOLVE_SCRAMBLE, { anyStart: true, settings: { ...SETTINGS, beam: 200 } });
    const began = performance.now();
    for (const reading of readings) stream.push(reading);
    return { turns, stream, searchedFor: performance.now() - began };
  };

  it.each([
    ["+2", 1],
    ["DNF", 5],
  ] as const)("keeps every turn of a %s, in less time than one more search would take", (ending, short) => {
    const { turns, stream, searchedFor } = solve(short);
    const began = performance.now();
    const found = stream.finish({ ending });
    expect(performance.now() - began).toBeLessThan(searchedFor);
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, turns)).toBe(0);
  });

  it.each([
    ["one turn short of solved", 1],
    ["five turns short of solved", 5],
  ])("keeps every turn of a solve left %s when the ending is unsure", (_, short) => {
    const { turns, stream } = solve(short);
    const found = stream.finish({ ending: "unsure" });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, turns)).toBe(0);
  });

  it("recovers a solve lost at its start from solved, though the solved cube at its end is dimly seen", () => {
    const clip = unpackClip(solve80DimEnd);
    const found = findTurns(clip.readings, clip.scramble, { expectSolved: true });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, solve80DimEnd.turns as FaceTurn[])).toBe(0);
  }, 120_000);

  it("does not search back from solved when the ending is unsure and the cube was clearly not left solved", () => {
    const { turns, stream, searchedFor } = solve(5);
    const began = performance.now();
    const found = stream.finish({ ending: "unsure" });
    expect(performance.now() - began).toBeLessThan(searchedFor / 5);
    expect(turnErrors(found.turns, turns)).toBe(0);
  });

  describe("when the cube was hidden for 3 s and a narrow search lost the turns", () => {
    const narrow = { ...SETTINGS, beam: 100 };
    const lose = (short: number) => {
      const turns = SOLVE_TURNS.slice(0, SOLVE_TURNS.length - short);
      const end = turns.at(-1)!.at + 1000;
      const start = recentre(scrambleToFacelets(SOLVE_SCRAMBLE));
      const readings = simulateReadings({ start, turns, end, fps: 30, wrong: 0.05, hidden: 0.1, seed: 6 }).map((r) =>
        r.at >= end - 4000 && r.at < end - 1000 ? { ...r, present: Float32Array.from([0, 0, 0, 1, 0, 0]) } : r,
      );
      const stream = streamTurns(SOLVE_SCRAMBLE, { settings: narrow });
      for (const reading of readings) stream.push(reading);
      return { turns, stream };
    };

    it("finds the turns of a +2 from the cube seen one turn short of solved at its end", () => {
      const { turns, stream } = lose(1);
      expect(turnErrors(stream.sofar(), turns)).toBeGreaterThan(0);
      const found = stream.finish({ ending: "unsure" });
      expect(found.outcome).toEqual({ kind: "full" });
      expect(turnErrors(found.turns, turns)).toBe(0);
      expect(found.oneTurnLeft).toBe(true);
    }, 60_000);

    it("does not call a DNF one turn short of solved", () => {
      const { stream } = lose(5);
      expect(stream.finish({ ending: "unsure" }).oneTurnLeft).toBeUndefined();
    }, 60_000);
  });

  describe("when a DNF is filmed with many stickers misread", () => {
    const quick = 9;
    const first = SOLVE_TURNS.length - 5 - 4 - quick;
    const hiddenFrom = SOLVE_TURNS[first]!.at;
    const film = (burst: boolean, seed: number) => {
      const turns = SOLVE_TURNS.slice(0, -5).map((turn, i) => {
        const late = i - first;
        return !burst || late < 0
          ? turn
          : { ...turn, at: hiddenFrom + 50 * Math.min(late, quick) + 500 * Math.max(0, late - quick + 1) };
      });
      const readings = simulateReadings({
        start: recentre(scrambleToFacelets(SOLVE_SCRAMBLE)),
        turns,
        end: turns.at(-1)!.at + 1000,
        fps: 30,
        wrong: 0.3,
        hidden: 0.2,
        seed,
      });
      const stream = streamTurns(SOLVE_SCRAMBLE, { settings: { ...SETTINGS, beam: 1000 } });
      const seen = burst ? covered(readings, hiddenFrom - 60, hiddenFrom + 50 * quick + 20) : readings;
      for (const reading of seen) stream.push(reading);
      return { turns, found: stream.finish({ ending: "unsure" }) };
    };

    it.each([4, 6, 8])("follows it only up to the turns that were lost, seed %i", (seed) => {
      const { turns, found } = film(true, seed);
      if (found.outcome.kind !== "partial") throw new Error(found.outcome.kind);
      expect(Math.abs(found.outcome.until - hiddenFrom)).toBeLessThan(500);
      expect(
        turnErrors(
          found.turns,
          turns.filter((turn) => turn.at < hiddenFrom),
        ),
      ).toBe(0);
    });

    it.each([4, 6, 8])("follows it to its end when no turn was lost, seed %i", (seed) => {
      const { turns, found } = film(false, seed);
      expect(found.outcome).toEqual({ kind: "full" });
      expect(turnErrors(found.turns, turns)).toBe(0);
    });
  });

  it("still recovers a hard solve from solved when the ending is unsure", () => {
    const clip = unpackClip(solve9);
    const stream = streamTurns(clip.scramble);
    for (const reading of clip.readings) stream.push(reading);
    const found = stream.finish({ ending: "unsure" });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(found.turns).toEqual(stream.finish({ ending: "solved" }).turns);
  }, 120_000);
});

describe("a solve whose start was not seen", () => {
  const settings = { ...SETTINGS, beam: 200 };
  const start = recentre(scrambleToFacelets(SOLVE_SCRAMBLE));
  const stateAfter = (from: string, turns: readonly FaceTurn[]) =>
    recentre(
      applyMoves(
        from,
        turns.map((t) => `${t.face}${["", "", "2", "'"][t.quarters]}` as Move),
      ),
    );
  const push = (readings: readonly Reading[], scramble = SOLVE_SCRAMBLE) => {
    const stream = streamTurns(scramble, { anyStart: true, settings });
    const began = performance.now();
    for (const reading of readings) stream.push(reading);
    return { stream, searchedFor: performance.now() - began };
  };

  it("keeps the turns from where the cube is seen well again to solved, and names the rest as not seen", () => {
    const { stream } = push(covered(SOLVE_READINGS, 0, 8000));
    const found = stream.finish({ ending: "solved" });
    expect(found.outcome).toEqual({ kind: "full" });
    expect(found.gaps).toHaveLength(1);
    const [gap] = found.gaps!;
    expect(gap!.from).toBe(SOLVE_READINGS[0]!.at);
    expect(gap!.to).toBeGreaterThanOrEqual(8000);
    expect(gap!.to).toBeLessThan(SOLVE_TURNS.at(-1)!.at - 5000);
    expect(found.seenFrom).toBe(gap!.to);
    const later = SOLVE_TURNS.filter((t) => t.at > gap!.to);
    expect(turnErrors(found.turns, later)).toBe(0);
    expect(recentre(scrambleToFacelets(found.start!))).toBe(
      stateAfter(
        start,
        SOLVE_TURNS.filter((t) => t.at <= gap!.to),
      ),
    );
  });

  it("works out a solve seen to its end by going back over only its last few seconds", () => {
    const { stream, searchedFor } = push(SOLVE_READINGS);
    const began = performance.now();
    const found = stream.finish({ ending: "solved" });
    const took = performance.now() - began;
    expect(found.outcome).toEqual({ kind: "full" });
    expect(turnErrors(found.turns, SOLVE_TURNS)).toBe(0);
    expect(took).toBeLessThan(searchedFor * (6000 / SOLVE_READINGS.at(-1)!.at));
  });

  it("says a solve cannot be worked out in less time than one more search takes", () => {
    const short = SOLVE_TURNS.slice(0, -5);
    const readings = simulateReadings({
      start,
      turns: short,
      end: short.at(-1)!.at + 1000,
      fps: 30,
      wrong: 0.05,
      hidden: 0.1,
      seed: 4,
    });
    const { stream, searchedFor } = push(readings, "R U F2 D' L B2 U' R2");
    const began = performance.now();
    const found = stream.finish({ ending: "solved" });
    expect(performance.now() - began).toBeLessThan(searchedFor);
    expect(found).toMatchObject({ turns: [], outcome: { kind: "noFit" } });
  });
});

describe("reconstructSolve", () => {
  it("uses the camera it is given to name moves", () => {
    const [c, s] = [Math.cos(1.2), Math.sin(1.2)];
    const turn = [c, 0, s, 0, 1, 0, -s, 0, c];
    const matrix = CAMERA.matrix.map((_, i) =>
      [0, 1, 2].reduce((sum, k) => sum + turn[3 * Math.floor(i / 3) + k]! * CAMERA.matrix[3 * k + (i % 3)]!, 0),
    );
    const tilted = { ...CAMERA, matrix };
    const [, readings] = simulateMoves("y R x U", { pauseMs: 400, camera: tilted });
    expect(reconstructSolve(readings, "", { expectSolved: false, camera: tilted }).moves.map((m) => m.move)).toEqual(
      parseMoves("y R x U"),
    );
  });

  it("names moves with only the wide moves the solver is known to use", () => {
    const [, readings] = simulateMoves("R d' R", { pauseMs: 400, fps: 60 });
    const named = reconstructSolve(readings, "", { expectSolved: false, uses: new Set(["r"]) }).moves.map(
      (m) => m.move,
    );
    expect(["R U' y R", "R y U' R"]).toContain(named.join(" "));
  });
});
