import { SETTINGS, search, tidyTurns, topOf, turnPrice, type FaceTurn } from "./search";
import { simulateReadings, turnsByCentre } from "./simulate";
import { unpackClip } from "./readings";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre, type Move } from "../cube/moves";
import solve2 from "../fixtures/readings/solve-2.json";

const SOLVED = scrambleToFacelets("");
const clip = unpackClip(solve2);
const SOLVE = {
  start: recentre(scrambleToFacelets(clip.scramble)),
  turns: turnsByCentre(clip.scramble, [...clip.startHold, ...clip.moves]),
  end: 0,
  fps: 30,
  wrong: 0,
  hidden: 0,
  seed: 0,
};
SOLVE.end = SOLVE.turns.at(-1)!.at + 1000;

const faces = (turns: readonly FaceTurn[]) => tidyTurns(turns).map((t) => `${t.face}${t.quarters}`);
const turnsOf = (moves: string) => turnsByCentre("", parseMoves(moves));
const isExact = (options: Parameters<typeof simulateReadings>[0]) =>
  faces(search(simulateReadings(options), options.start).best()).join(" ") === faces(options.turns).join(" ");
const turnAll = (start: string, turns: readonly FaceTurn[]) =>
  applyMoves(
    start,
    turns.map((t) => `${t.face}${["", "", "2", "'"][t.quarters]}` as Move),
  );

describe("turnsByCentre", () => {
  it("names each turn by the centre colour that turned, so the moves and the turns end in the same state", () => {
    const held = applyMoves(scrambleToFacelets(clip.scramble), [...clip.startHold, ...clip.moves]);
    expect(turnAll(SOLVE.start, SOLVE.turns)).toBe(recentre(held));
  });

  it("turns a wide move, a slice and a rotation into the face turns they make", () => {
    const mixed = parseMoves("r M' E S2 x u' y b d2 z f l'");
    expect(turnAll(SOLVED, turnsByCentre("", mixed))).toBe(recentre(applyMoves(SOLVED, mixed)));
  });

  it("spaces the turns four a second and gives a slice's two faces one time", () => {
    expect(turnsOf("R x M U").map((t) => t.at)).toEqual([1000, 1250, 1250, 1500]);
  });
});

describe("search", () => {
  it("follows a clean solve exactly", () => {
    expect(faces(search(simulateReadings(SOLVE), SOLVE.start).best())).toEqual(faces(SOLVE.turns));
  });

  it("gets at least 17 of 20 noisy solves exactly right", () => {
    const exact = Array.from({ length: 20 }, (_, seed) => seed).filter((seed) =>
      isExact({ ...SOLVE, wrong: 0.1, hidden: 0.2, seed }),
    );
    expect(exact.length).toBeGreaterThanOrEqual(17);
  }, 120_000);

  it("invents no turns while the cube is held still for ten seconds", () => {
    const readings = simulateReadings({
      start: SOLVED,
      turns: [],
      end: 10_000,
      fps: 30,
      wrong: 0.2,
      hidden: 0.2,
      seed: 1,
    });
    expect(search(readings, SOLVED).best()).toEqual([]);
  });

  it("invents no turn from a misreading repeated while the cube is held still", () => {
    const readings = simulateReadings({
      start: SOLVE.start,
      turns: [],
      end: 10_000,
      fps: 30,
      wrong: 0,
      hidden: 0,
      seed: 2,
      present: [1, 0, 1, 0, 0, 0],
      lookalikes: [1000, 3000, 5000, 7000].map((from) => ({
        from,
        to: from + 500,
        turn: { face: "D", quarters: 1, at: 0 },
      })),
    });
    expect(search(readings, SOLVE.start).best()).toEqual([]);
  });

  it("carries on after a quarter of a second without frames", () => {
    expect(isExact({ ...SOLVE, wrong: 0.05, hidden: 0.1, seed: 3, gaps: [[4000, 4256]] })).toBe(true);
  });

  it("follows quick turns filmed by a slow camera, where about one turn falls in every gap between pictures", () => {
    const turns = turnsByCentre(clip.scramble, [...clip.startHold, ...clip.moves], 1000, 70);
    const quick = { ...SOLVE, turns, end: turns.at(-1)!.at + 1000, fps: 15, wrong: 0.1, hidden: 0.2 };
    const exact = Array.from({ length: 12 }, (_, seed) => seed).filter((seed) => {
      const readings = simulateReadings({ ...quick, seed, present: [1, 1, 1, 0, 0, 0] });
      const found = search(readings, SOLVE.start, { ...SETTINGS, beam: 200 }).best();
      return faces(found).join(" ") === faces(turns).join(" ");
    });
    expect(exact.length).toBeGreaterThanOrEqual(9);
  }, 60_000);

  it("gives each turn a time within 150 ms", () => {
    const found = search(simulateReadings(SOLVE), SOLVE.start).best();
    expect(found).toHaveLength(SOLVE.turns.length);
    const late = found.filter((turn, i) => Math.abs(turn.at - SOLVE.turns[i]!.at) > 150);
    expect(late).toEqual([]);
  });

  it("finds nothing in no frames", () => {
    expect(search([], SOLVED).best()).toEqual([]);
  });
});

describe("turnPrice", () => {
  const priceAfter = (gaps: number[]) => {
    const price = turnPrice(SETTINGS);
    let at = 0;
    price(at);
    return gaps.map((gap) => price((at += gap))).at(-1)!;
  };
  const steady = (gap: number) => Array.from({ length: 20 }, () => gap);

  it("asks less for a turn the slower the camera, down to a floor", () => {
    const prices = [1000 / 60, 1000 / 30, 1000 / 20, 1000 / 5].map((gap) => priceAfter(steady(gap)));
    expect(prices[0]).toBeCloseTo(SETTINGS.turnCost);
    expect(prices[1]).toBeLessThan(prices[0]!);
    expect(prices[2]).toBeLessThan(prices[1]!);
    expect(prices[2]).toBeGreaterThanOrEqual(3);
    expect(prices[3]).toBe(3);
  });

  it("never asks more than the full price", () => {
    expect(priceAfter(steady(1000 / 120))).toBe(SETTINGS.turnCost);
    expect(turnPrice(SETTINGS)(0)).toBe(SETTINGS.turnCost);
  });

  it("stays the same when a quick camera skips a picture or stalls once", () => {
    expect(priceAfter([...steady(16), 32])).toBe(SETTINGS.turnCost);
    expect(priceAfter([...steady(16), 400, 16])).toBe(SETTINGS.turnCost);
  });

  it("is the same when the pictures are read backwards", () => {
    expect(priceAfter(steady(-50))).toBe(priceAfter(steady(50)));
  });
});

describe("tidyTurns", () => {
  it("drops turns that cancel and joins turns that add up", () => {
    expect(faces(turnsOf("U U' R R L R"))).toEqual(["R3", "L1"]);
  });

  it("joins turns of one face that a cancelled pair had kept apart", () => {
    expect(faces(turnsOf("R U U' R"))).toEqual(["R2"]);
  });

  it("puts opposite faces in one order", () => {
    expect(faces(turnsOf("D U"))).toEqual(faces(turnsOf("U D")));
  });
});

describe("topOf", () => {
  it("keeps the same candidates, in the same order, as sorting every candidate by score", () => {
    let seed = 7;
    const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let round = 0; round < 300; round++) {
      const count = 1 + Math.floor(next() * 900);
      const scores = Float64Array.from({ length: count }, () => Math.round(next() * (round % 3 === 0 ? 5 : 1000)));
      const close = Array.from({ length: count }, (_, k) => k).filter(() => next() < 0.8);
      const beam = 1 + Math.floor(next() * 500);
      const sorted = [...close].sort((a, b) => scores[b]! - scores[a]!).slice(0, beam);
      expect(topOf([...close], scores, beam)).toEqual(sorted);
    }
  });
});
