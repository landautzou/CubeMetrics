import { createFrameGate } from "./gate";

const at60 = (n: number) => Array.from({ length: n }, (_, i) => (i * 1000) / 60);

describe("frame gate", () => {
  it("reads every frame while the reader keeps up", () => {
    const gate = createFrameGate();
    expect(at60(12).map((at) => gate(at, 3))).toEqual(Array(12).fill(true));
  });

  it("reads a 60 fps camera at 30 fps while more than a batch waits", () => {
    const gate = createFrameGate();
    expect(at60(8).map((at) => gate(at, 20))).toEqual([true, false, true, false, true, false, true, false]);
  });

  it("keeps every frame of a camera already slower than 40 fps, even when behind", () => {
    const gate = createFrameGate();
    const at36 = Array.from({ length: 8 }, (_, i) => i * 28);
    expect(at36.map((at) => gate(at, 20))).toEqual(Array(8).fill(true));
  });

  it("goes back to every frame once the reader has caught up", () => {
    const gate = createFrameGate();
    const times = at60(6);
    expect(times.slice(0, 4).map((at) => gate(at, 20))).toEqual([true, false, true, false]);
    expect(times.slice(4).map((at) => gate(at, 2))).toEqual([true, true]);
  });
});
