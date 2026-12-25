import { scrambleToFacelets } from "../../src/cube/cube";
import { applyMoves, recentre } from "../../src/cube/moves";
import type { RecordedClip } from "../../src/tracking/readings";
import { movingLabels } from "./moving";

const blank = { present: new Float32Array(6), stickers: new Float32Array(378), pose: new Float32Array(9) };
const clip = (times: number[]): RecordedClip => ({
  name: "made",
  scramble: "F R",
  startHold: [],
  moves: [],
  endsSolved: false,
  readings: times.map((at) => ({ at, ...blank })),
});
const cube = (moves: string) => recentre(scrambleToFacelets(moves));
const known = (stickers: string) => [...stickers].flatMap((colour, i) => (colour === "." ? [] : [i]));

describe("movingLabels", () => {
  it("keeps the colours a turn does not move and hides the ones it does", () => {
    const [before, during] = movingLabels(clip([1000, 1900]), [{ face: "U", quarters: 1, at: 2000 }], new Set());
    expect(before!.stickers).toBe(cube("F R"));
    const turned = applyMoves(cube("F R"), ["U"]);
    expect(known(during!.stickers).every((i) => during!.stickers[i] === turned[i])).toBe(true);
    expect(during!.stickers.slice(27, 36)).toBe(cube("F R").slice(27, 36));
    expect(during!.stickers.slice(0, 9)).toMatch(/^\.{4}[URFDLB]\.{4}$/);
    expect(during!.stickers.split(".").length - 1).toBe(20);
  });

  it("hides a face between two turns that undo each other, since they may not have happened", () => {
    const turns = [
      { face: "U", quarters: 1, at: 2000 },
      { face: "U", quarters: 3, at: 2800 },
    ] as const;
    const [between, after] = movingLabels(clip([2400, 3500]), turns, new Set());
    expect(between!.stickers.split(".").length - 1).toBe(20);
    expect(after!.stickers).toBe(cube("F R"));
  });

  it("leaves out the frames already labelled whole", () => {
    expect(movingLabels(clip([1000, 1016]), [], new Set([1000])).map((label) => label.at)).toEqual([1016]);
  });
});
