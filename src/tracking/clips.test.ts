import { findTurns, turnErrors } from "./reconstruct";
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

  it.fails(
    "does not yet recover the routine, until the 60 fps clip from the new camera position",
    () => {
      const result = exact("routine");
      expect(result.errors).toBe(0);
      expect(result.found.outcome).toEqual({ kind: "full" });
    },
    60_000,
  );
});
