import { judgeEnding } from "./ending";
import { unpackClip, type Reading } from "./readings";
import { simulateReadings, turnsByCentre } from "./simulate";
import { tidyTurns, type FaceTurn } from "./search";
import { scrambleToFacelets } from "../cube/cube";
import { invertMoves, parseMoves, recentre } from "../cube/moves";
import filmed from "../fixtures/readings/endings.json";
import solve3at60 from "../fixtures/readings/solve-3-60.json";

const SOLUTION = "R U R' U R U2 R' F R";

function stopped(left: string, options: { present?: number[] } = {}) {
  const scramble = [...parseMoves(left), ...invertMoves(parseMoves(SOLUTION))].join(" ");
  const turns = turnsByCentre(scramble, parseMoves(SOLUTION));
  const stop = turns.at(-1)!.at + 150;
  const start = recentre(scrambleToFacelets(scramble));
  const noise = { fps: 60, wrong: 0.05, hidden: 0.1, seed: 4 };
  return { scramble, turns, stop, readings: simulateReadings({ start, turns, end: stop + 500, ...noise, ...options }) };
}

const judge = ({ readings, stop, scramble, turns }: ReturnType<typeof stopped>) =>
  judgeEnding(readings, stop, scramble, turns);

describe("how a solve ended", () => {
  it.each([
    ["solved", ""],
    ["+2", "U"],
    ["+2", "R2"],
    ["DNF", "U R"],
    ["DNF", "U D"],
    ["DNF", "F R' U2 L"],
  ])("is %s when the cube is left at '%s' from solved", (ending, left) => {
    expect(judge(stopped(left))).toBe(ending);
  });

  it("is solved at the end of a recorded solve, and a DNF when the timer stops well before it", () => {
    const { readings, scramble } = unpackClip(solve3at60);
    const turns = solve3at60.turns as FaceTurn[];
    expect(judgeEnding(readings, turns.at(-1)!.at + 150, scramble, turns)).toBe("solved");
    const waits = tidyTurns(turns).flatMap((turn, i, all) =>
      (all[i + 1]?.at ?? 0) - turn.at > 700 ? [turn.at + 200] : [],
    );
    expect(waits.length).toBeGreaterThan(3);
    const early = waits.slice(0, -1).map((stop) => judgeEnding(readings, stop, scramble, turns));
    expect(early).toContain("DNF");
    expect(early.filter((ending) => ending === "solved" || ending === "+2")).toEqual([]);
  });

  describe("on filmed endings", () => {
    const endings = filmed.map(({ ending, stop, turns, clip }) => ({
      ending,
      name: clip.name,
      judged: judgeEnding(unpackClip(clip).readings, stop, clip.scramble, turns as FaceTurn[]),
    }));

    it("tells a solved cube, a +2 and a DNF apart", () => {
      expect(endings.filter(({ judged }) => judged !== "unsure").map(({ name, judged }) => [name, judged])).toEqual([
        ["ending-1", "solved"],
        ["ending-2", "solved"],
        ["ending-3", "+2"],
        ["ending-4", "+2"],
        ["ending-5", "+2"],
        ["ending-8", "DNF"],
      ]);
    });

    const readAtTheStop = (count: number) =>
      filmed.map(({ stop, turns, clip }) => {
        const { readings } = unpackClip(clip);
        const near = readings.filter((r) => r.at >= stop - 50 && r.at <= stop + 300);
        const few = Array.from({ length: count }, (_, i) => near[Math.floor((i * near.length) / count)]!);
        return judgeEnding(few, stop, clip.scramble, turns as FaceTurn[]);
      });

    it("tells them apart from three frames, all a busy graphics card may read, but not from two", () => {
      expect(readAtTheStop(3)).toEqual(endings.map(({ judged }) => judged));
      expect(new Set(readAtTheStop(2))).toEqual(new Set(["unsure"]));
    });

    it("is never wrong, only unsure, when the track was lost or a turn was half made", () => {
      expect(endings.filter(({ ending, judged }) => judged !== ending && judged !== "unsure")).toEqual([]);
    });

    it("gives a solved cube no +2 whatever one turn the tracking wrongly ends on", () => {
      const turns = ["U", "R", "F", "D", "L", "B"].flatMap((face) =>
        [1, 2, 3].map((quarters) => ({ face, quarters, at: 0 })),
      );
      const judged = filmed
        .filter(({ ending }) => ending === "solved")
        .flatMap(({ stop, clip }) =>
          turns.map((turn) => judgeEnding(unpackClip(clip).readings, stop, "", [turn as FaceTurn])),
        );
      expect(judged).toHaveLength(36);
      expect(new Set(judged)).toEqual(new Set(["solved"]));
    });
  });

  it("is unsure when the tracked turns disagree with the picture, so a lost track gives no penalty", () => {
    const solve = stopped("U");
    expect(judge({ ...solve, turns: solve.turns.slice(0, -1) })).toBe("unsure");
  });

  it("is unsure when the cube is out of view at the stop", () => {
    const solve = stopped("U");
    const hidden = (r: Reading) => r.at < solve.stop - 50;
    expect(judge({ ...solve, readings: solve.readings.filter(hidden) })).toBe("unsure");
    expect(judge(stopped("U", { present: [0, 0, 0, 0, 0, 0] }))).toBe("unsure");
  });
});
