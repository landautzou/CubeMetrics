import { scrambleToFacelets } from "../cube/cube";
import { parseMoves } from "../cube/moves";
import solve3at60 from "../fixtures/readings/solve-3-60.json";
import solve71OtherStart from "../fixtures/readings/solve-71-other-start.json";
import solveUnknownStart from "../fixtures/readings/solve-unknown-start.json";
import { unpackClip, type Reading } from "./readings";
import { simulateReadings } from "./simulate";
import { slippedScramble } from "./slips";

const SCRAMBLE = "R U2 F' L D2 B R' U L2 F D' R2";
const THREE_FACES = [1, 1, 1, 0, 0, 0];

const still = (made: string, options: { present?: number[]; wrong?: number } = {}): Reading[] =>
  simulateReadings({
    start: scrambleToFacelets(made),
    turns: [],
    end: 500,
    fps: 30,
    wrong: options.wrong ?? 0.05,
    hidden: 0.1,
    seed: 5,
    present: options.present ?? THREE_FACES,
  });

const opening = (clip: ReturnType<typeof unpackClip>) => {
  const from = clip.readings[0]!.at;
  return clip.readings.filter((r) => r.at < from + 500);
};

describe("slippedScramble", () => {
  it.each([
    ["skipped a move", "R U2 F' L D2 R' U L2 F D' R2"],
    ["turned a face the wrong way", "R U2 F L D2 B R' U L2 F D' R2"],
    ["turned the wrong face", "R U2 F' L D2 B R' U L2 B D' R2"],
    ["turned once too often", "R U2 F' L D2 B R' U L2 F U D' R2"],
  ])("finds the cube that was really there when the solver %s", (_, made) => {
    const found = slippedScramble(SCRAMBLE, still(made));
    expect(found).not.toBeNull();
    expect(scrambleToFacelets(found!)).toBe(scrambleToFacelets(made));
  });

  it("finds nothing when the cube was scrambled as listed, also when it is read badly", () => {
    for (const wrong of [0, 0.1, 0.3]) expect(slippedScramble(SCRAMBLE, still(SCRAMBLE, { wrong }))).toBeNull();
  });

  it("leaves a cube one turn past the scramble alone, because that may be the first turn of the solve", () => {
    for (const turn of ["U", "R", "F2"]) expect(slippedScramble(SCRAMBLE, still(`${SCRAMBLE} ${turn}`))).toBeNull();
  });

  it("finds nothing when more than one slip went wrong", () => {
    expect(slippedScramble(SCRAMBLE, still("R' U2 F' L D2 B2 R' U L2 F' D' R2"))).toBeNull();
  });

  it("does not choose between slips that look the same from where the camera is", () => {
    const onlyTop = { present: [1, 0, 0, 0, 0, 0], wrong: 0 };
    const [first, second] = [`U ${SCRAMBLE}`, "R B U2 F' L D2 B R' U L2 F D' R2"].map(scrambleToFacelets);
    expect(first!.slice(0, 9)).toBe(second!.slice(0, 9));
    expect(slippedScramble(SCRAMBLE, still(`U ${SCRAMBLE}`, onlyTop))).toBeNull();
    expect(slippedScramble(SCRAMBLE, still(`U ${SCRAMBLE}`, { wrong: 0 }))).toBe(`U ${SCRAMBLE}`);
  });

  it("finds nothing without pictures of the cube", () => {
    expect(slippedScramble(SCRAMBLE, [])).toBeNull();
    expect(slippedScramble(SCRAMBLE, still("R", { present: [0, 0, 0, 0, 0, 0] }))).toBeNull();
    expect(slippedScramble("", still("R U F L D B"))).toBeNull();
  });

  it("finds the slip on filmed solves, and none where the scramble was right", () => {
    const slipped = unpackClip(solve71OtherStart);
    const made = ["L", ...parseMoves(slipped.scramble).slice(1)].join(" ");
    expect(slippedScramble(slipped.scramble, opening(slipped))).toBe(made);
    for (const clip of [solve3at60, solveUnknownStart].map((raw) => unpackClip(raw)))
      expect(slippedScramble(clip.scramble, opening(clip))).toBeNull();
  });
});
