import { packClip, unpackClip } from "./readings";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, recentre } from "../cube/moves";
import solve1 from "../fixtures/readings/solve-1.json";
import solve2 from "../fixtures/readings/solve-2.json";
import routine from "../fixtures/readings/routine.json";

const RAW = { "solve-1": solve1, "solve-2": solve2, routine } as const;

describe("unpackClip", () => {
  it.each(Object.keys(RAW) as (keyof typeof RAW)[])("unpacks %s into frames in time order", (name) => {
    const clip = unpackClip(RAW[name]);
    expect(clip.name).toBe(name);
    expect(clip.readings.length).toBeGreaterThan(500);
    clip.readings.forEach((r) => {
      expect(r.present).toHaveLength(6);
      expect(r.stickers).toHaveLength(378);
      expect(r.pose).toHaveLength(9);
    });
    const times = clip.readings.map((r) => r.at);
    expect(times.slice(1).filter((t, i) => t <= times[i]!)).toEqual([]);
  });

  it("gives each sticker chances that add up to one", () => {
    const { stickers } = unpackClip(solve1).readings[0]!;
    for (let s = 0; s < 54; s++) {
      const sum = stickers.slice(s * 7, s * 7 + 7).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1, 1);
    }
  });

  it("reads the scramble, the start hold and the checked moves", () => {
    const clip = unpackClip(solve2);
    expect(clip.scramble).toBe("D2 L' F' R2 B' D2 L2 F' L2 D2 F' D2 F R F2 U B' R U' L F'");
    expect(clip.startHold).toEqual(["z", "y"]);
    expect(clip.moves.slice(-4)).toEqual(["r'", "U", "r", "U2"]);
    expect(clip.endsSolved).toBe(true);
    expect(unpackClip(routine).endsSolved).toBe(false);
  });

  it.each([solve1, solve2])("keeps moves for $name that end solved from its scramble", (raw) => {
    const clip = unpackClip(raw);
    const end = applyMoves(scrambleToFacelets(clip.scramble), [...clip.startHold, ...clip.moves]);
    expect(recentre(end)).toBe(scrambleToFacelets(""));
  });

  it("gives the pose back in the reader's range", () => {
    const { pose } = unpackClip(solve1).readings[0]!;
    pose.forEach((v) => expect(Math.abs(v)).toBeLessThanOrEqual(1));
  });

  it("refuses a clip whose data does not match its frames", () => {
    expect(() => unpackClip({ ...routine, at: [0] })).toThrow(/393/);
  });

  it("refuses a clip whose frame times are not in order", () => {
    const at = [...routine.at];
    [at[1], at[2]] = [at[2]!, at[1]!];
    expect(() => unpackClip({ ...routine, at })).toThrow(/order/);
  });

  it("refuses something that is not a recorded clip", () => {
    expect(() => unpackClip({ name: "x" })).toThrow(/not a recorded clip/);
  });
});

describe("packClip", () => {
  it("packs readings so they unpack to the same frames, to the nearest step", () => {
    const { readings } = unpackClip(solve1);
    const packed = JSON.parse(JSON.stringify(packClip("failed-7", "R U", readings)));
    const clip = unpackClip(packed);
    expect(clip).toMatchObject({ name: "failed-7", scramble: "R U", startHold: [], moves: [], endsSolved: true });
    expect(clip.readings).toEqual(readings);
  });

  it("drops a frame whose time repeats, so the clip still unpacks", () => {
    const { readings } = unpackClip(solve1);
    const twice = [readings[0]!, readings[0]!, readings[1]!];
    expect(unpackClip(packClip("x", "", twice)).readings.map((r) => r.at)).toEqual([readings[0]!.at, readings[1]!.at]);
  });
});
