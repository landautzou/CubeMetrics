import { findTurns, reconstructSolve, turnErrors } from "./reconstruct";
import type { Move } from "../cube/moves";
import { unpackClip } from "./readings";
import { turnsByCentre } from "./simulate";
import solve1 from "../fixtures/readings/solve-1.json";
import solve2 from "../fixtures/readings/solve-2.json";
import routine from "../fixtures/readings/routine.json";

const RAW = { "solve-1": solve1, "solve-2": solve2, routine } as const;

const exact = (name: keyof typeof RAW) => {
  const clip = unpackClip(RAW[name]);
  const truth = turnsByCentre(clip.scramble, [...clip.startHold, ...clip.moves]);
  const found = findTurns(clip.readings, clip.scramble, { expectSolved: clip.endsSolved });
  return { found, errors: turnErrors(found.turns, truth), total: turnErrors([], truth) };
};

const ALGORITHMS = [
  "x R2 F R F' R U2 r' U r U2",
  "R U R' U' R' F R2 U' R' U' R U R' F'",
  "R U R' U R U2 R'",
  "R U2 R' U' R U' R'",
  "F R U R' U' F'",
];

const KINDS = { wide: "rludfb", slice: "MES", rotation: "xyz" } as const;

function matched(named: readonly Move[], truth: readonly Move[]): boolean[] {
  const table = Array.from({ length: named.length + 1 }, () => Array.from({ length: truth.length + 1 }, () => 0));
  for (let i = named.length - 1; i >= 0; i--) {
    for (let j = truth.length - 1; j >= 0; j--) {
      table[i]![j] = named[i] === truth[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const right = truth.map(() => false);
  for (let i = 0, j = 0; i < named.length && j < truth.length;) {
    if (named[i] === truth[j]) {
      right[j] = true;
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  return right;
}

const nameScore = (name: keyof typeof RAW) => {
  const clip = unpackClip(RAW[name]);
  const result = reconstructSolve(clip.readings, clip.scramble, {
    expectSolved: clip.endsSolved,
    startHold: clip.startHold,
    algorithms: ALGORITHMS,
  });
  const right = matched(
    result.moves.map((m) => m.move),
    clip.moves,
  );
  const kind = (letters: string) => clip.moves.map((m, j) => [letters.includes(m[0]!), right[j]] as const);
  return {
    name,
    right: right.filter(Boolean).length,
    total: clip.moves.length,
    kinds: Object.fromEntries(
      Object.entries(KINDS).map(([label, letters]) => {
        const of = kind(letters).filter(([is]) => is);
        return [label, `${of.filter(([, ok]) => ok).length} of ${of.length}`];
      }),
    ),
  };
};

describe("the recorded clips", () => {
  it.each([
    ["solve-1", 82],
    ["solve-2", 67],
  ] as const)(
    "recovers every face turn of %s",
    (name, total) => {
      const result = exact(name);
      expect(result.total).toBe(total);
      expect(result.errors).toBe(0);
      expect(result.found.outcome).toEqual({ kind: "full" });
    },
    60_000,
  );

  it("still gets the routine wrong, until the 60 fps clip from the new camera position replaces it", () => {
    const result = exact("routine");
    expect(result.total).toBeGreaterThan(0);
    expect(result.errors).toBeGreaterThan(0);
  }, 60_000);

  it("names at least 90% of the moves of the clips whose turns are all found, as the checked lists do", () => {
    const scores = (["solve-1", "solve-2", "routine"] as const).map(nameScore);
    console.log(scores.map((s) => `${s.name}: ${s.right} of ${s.total}, ${JSON.stringify(s.kinds)}`).join("; "));
    const exact = scores.filter((s) => s.name !== "routine");
    const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
    expect(sum(exact.map((s) => s.right)) / sum(exact.map((s) => s.total))).toBeGreaterThanOrEqual(0.9);
  }, 180_000);
});
