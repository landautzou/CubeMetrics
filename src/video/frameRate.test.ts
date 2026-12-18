import { FRAMES_TO_MEASURE, classifyFrameRate, measureFrameRate } from "./frameRate";

const frames = (count: number, fps: number) => Array.from({ length: count }, (_, i) => i / fps);

describe("measureFrameRate", () => {
  it("turns evenly spaced frame times into frames per second", () => {
    expect(measureFrameRate(frames(FRAMES_TO_MEASURE, 60))).toBeCloseTo(60, 6);
    expect(measureFrameRate(frames(FRAMES_TO_MEASURE, 30))).toBeCloseTo(30, 6);
    expect(measureFrameRate(frames(FRAMES_TO_MEASURE, 30_000 / 1001))).toBeCloseTo(29.97, 2);
  });

  it("ignores a dropped frame, which leaves one interval twice as long", () => {
    const dropped = frames(FRAMES_TO_MEASURE + 1, 60).filter((_, i) => i !== 10);
    expect(measureFrameRate(dropped)).toBeCloseTo(60, 6);
  });

  it("ignores repeated and backwards times, as when a file loops back to the start", () => {
    const looped = [...frames(10, 30), 0, 0, ...frames(10, 30).map((t) => t + 0.001)];
    expect(measureFrameRate(looped)).toBeCloseTo(30, 6);
  });

  it("has no answer with fewer than two forward intervals", () => {
    expect(measureFrameRate([])).toBeNull();
    expect(measureFrameRate([0.5])).toBeNull();
    expect(measureFrameRate([0, 1 / 60])).toBeNull();
    expect(measureFrameRate([0, 0, 0, 0])).toBeNull();
  });
});

describe("classifyFrameRate", () => {
  it("accepts 60 fps footage, including NTSC's 59.94", () => {
    expect(classifyFrameRate(60)).toEqual({ kind: "accepted", fps: 60, standard: 60 });
    expect(classifyFrameRate(59.94)).toEqual({ kind: "accepted", fps: 59.94, standard: 60 });
    expect(classifyFrameRate(57)).toMatchObject({ kind: "accepted", standard: 60 });
  });

  it("accepts 30 fps footage, including NTSC's 29.97, and counts rates between the two as 30", () => {
    expect(classifyFrameRate(30)).toEqual({ kind: "accepted", fps: 30, standard: 30 });
    expect(classifyFrameRate(29.97)).toEqual({ kind: "accepted", fps: 29.97, standard: 30 });
    expect(classifyFrameRate(28.5)).toMatchObject({ kind: "accepted", standard: 30 });
    expect(classifyFrameRate(50)).toMatchObject({ kind: "accepted", standard: 30 });
  });

  it("rejects anything slower than 30 fps, such as 24 fps film", () => {
    expect(classifyFrameRate(24)).toEqual({ kind: "rejected", fps: 24 });
    expect(classifyFrameRate(28.4)).toEqual({ kind: "rejected", fps: 28.4 });
  });
});
