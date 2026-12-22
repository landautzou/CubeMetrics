import { frameLabels } from "./labels";
import { reconstructSolve } from "./reconstruct";
import { unpackClip } from "./readings";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, recentre } from "../cube/moves";
import solve2 from "../fixtures/readings/solve-2.json";

const SOLVED = scrambleToFacelets("");
const clip = unpackClip(solve2);
const result = reconstructSolve(clip.readings, clip.scramble, { startHold: clip.startHold });

describe("frameLabels", () => {
  it("labels every frame away from a move with the cube as it was then", () => {
    const labels = frameLabels(clip, result)!;
    expect(labels.length).toBeGreaterThan(100);
    expect(labels[0]!.stickers).toBe(recentre(applyMoves(scrambleToFacelets(clip.scramble), clip.startHold)));
    expect(labels.at(-1)!.stickers).toBe(SOLVED);
  }, 60_000);

  it("labels each frame with how the cube is held", () => {
    const labels = frameLabels(clip, result)!;
    expect(applyMoves(SOLVED, labels[0]!.hold)).toBe(applyMoves(SOLVED, clip.startHold));
  });

  it("leaves out frames within 150 ms of a move", () => {
    const labels = frameLabels(clip, result)!;
    const near = labels.filter((label) => result.moves.some((m) => Math.abs(m.at - label.at) <= 150));
    expect(near).toEqual([]);
  });

  it("labels the cube from the turns found, not from the names", () => {
    const labels = frameLabels(clip, { ...result, moves: [] })!;
    expect(labels.at(-1)!.stickers).toBe(SOLVED);
    const near = labels.filter((label) => result.turns.some((t) => Math.abs(t.at - label.at) <= 150));
    expect(near).toEqual([]);
  });

  it("labels nothing from a reconstruction that is not full", () => {
    expect(frameLabels(clip, { moves: [], turns: [], outcome: { kind: "noFit" }, fit: 0 })).toBeNull();
    expect(frameLabels(clip, { ...result, outcome: { kind: "partial", until: 5000 } })).toBeNull();
  });
});
