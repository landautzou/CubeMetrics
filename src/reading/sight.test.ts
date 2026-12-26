import { cubeSight } from "./sight";

function faces(colours: number[][]) {
  const stickers = new Float32Array(54 * 7);
  colours.flat().forEach((c, s) => (stickers[s * 7 + c] = 0.9));
  return { present: Float32Array.from([1, 1, 0, 0, 0, 0]), stickers };
}
const BOX = { cx: 1280, cy: 1100, size: 300, sure: 0.97 };
const SIZE = { width: 2560, height: 1440 };

describe("what the hands-free timer is told about the cube", () => {
  it("gives the place as if the picture were 720 high, the turning chance, and how plain the seen faces are", () => {
    const solved = faces([Array<number>(9).fill(2), Array<number>(9).fill(4)]);
    expect(cubeSight(5, SIZE, BOX, solved, 0.3)).toEqual({ at: 5, cube: { x: 640, y: 550 }, turning: 0.3, plain: 1 });
    const mixed = faces([
      [0, 0, 0, 1, 1, 2, 3, 4, 5],
      [1, 1, 1, 0, 0, 2, 3, 4, 5],
    ]);
    expect(cubeSight(5, SIZE, BOX, mixed).plain).toBeCloseTo(1 / 3);
  });

  it("does not call a doubtful box a cube", () => {
    const nothing = { at: 5, cube: null, turning: 0, plain: null };
    expect(cubeSight(5, SIZE, { ...BOX, sure: 0.8 }, faces([]), 0.9)).toEqual(nothing);
    expect(cubeSight(5, SIZE)).toEqual(nothing);
  });

  it("knows where a covered cube is, but not how plain it is", () => {
    const covered = { ...faces([]), present: new Float32Array(6).fill(0.4) };
    expect(cubeSight(5, SIZE, BOX, covered)).toEqual({ at: 5, cube: { x: 640, y: 550 }, turning: 0, plain: null });
  });

  it("knows where a cube is that was only looked for", () => {
    expect(cubeSight(5, SIZE, BOX)).toEqual({ at: 5, cube: { x: 640, y: 550 }, turning: 0, plain: null });
  });
});
