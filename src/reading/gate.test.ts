import { createFrameGate } from "./gate";

const at60 = (n: number) => Array.from({ length: n }, (_, i) => (i * 1000) / 60);

describe("frame gate", () => {
  it("reads every frame while the reader keeps up", () => {
    const gate = createFrameGate();
    expect(at60(12).map((at) => gate(at, 3))).toEqual(Array(12).fill(true));
  });

  it("reads a 60 fps camera at 30 fps once it is far behind, and every frame before that", () => {
    const kept = (waiting: number) => {
      const gate = createFrameGate();
      return at60(8).map((at) => gate(at, waiting));
    };
    expect(kept(96)).toEqual(Array(8).fill(true));
    expect(kept(97)).toEqual([true, false, true, false, true, false, true, false]);
  });

  it("keeps every frame of a camera already slower than 40 fps, even when behind", () => {
    const gate = createFrameGate();
    const at36 = Array.from({ length: 8 }, (_, i) => i * 28);
    expect(at36.map((at) => gate(at, 100))).toEqual(Array(8).fill(true));
  });

  it("goes back to every frame once the reader has caught up", () => {
    const gate = createFrameGate();
    const times = at60(6);
    expect(times.slice(0, 4).map((at) => gate(at, 100))).toEqual([true, false, true, false]);
    expect(times.slice(4).map((at) => gate(at, 2))).toEqual([true, true]);
  });

  it("leaves out more spare frames the further behind it is, and none of a solve's 30 a second", () => {
    const kept = (waiting: number, spare: boolean) => {
      const gate = createFrameGate();
      return at60(120).filter((at) => gate(at, waiting, spare)).length;
    };
    expect([3, 12, 32, 64].map((waiting) => kept(waiting, true))).toEqual([120, 60, 40, 20]);
    expect([3, 12, 64, 128].map((waiting) => kept(waiting, false))).toEqual([120, 120, 120, 60]);
  });

  it("reads no frame twice", () => {
    const gate = createFrameGate();
    expect([0, 17, 17, 33].map((at) => gate(at, 0))).toEqual([true, true, false, true]);
  });

  it("goes on at once when the camera's clock starts again while the reader is behind", () => {
    const gate = createFrameGate();
    gate(90_000, 100);
    expect([0, 17, 33].map((at) => gate(at, 100))).toEqual([true, false, true]);
  });
});
