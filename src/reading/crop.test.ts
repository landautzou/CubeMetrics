import { readerViews, sourcePoint } from "./crop";

const corners = (out: number) =>
  [
    [0, 0],
    [out, 0],
    [out, out],
    [0, out],
  ] as const;

describe("the crop", () => {
  it.each([
    [
      { cx: 1234.5, cy: 678.25, size: 450, out: 224, tilt: 20 },
      [
        [1100.023692571, 389.864628075],
        [1522.885371925, 543.773692571],
        [1368.976307429, 966.635371925],
        [946.114628075, 812.726307429],
      ],
    ],
    [
      { cx: 1234.5, cy: 678.25, size: 450, out: 224, tilt: -20 },
      [
        [946.114628075, 543.773692571],
        [1368.976307429, 389.864628075],
        [1522.885371925, 812.726307429],
        [1100.023692571, 966.635371925],
      ],
    ],
    [
      { cx: 360, cy: 480, size: 720, out: 320, tilt: 0 },
      [
        [0, 120],
        [720, 120],
        [720, 840],
        [0, 840],
      ],
    ],
  ])("maps the corners of %o to the frame points record.py's square samples", (view, expected) => {
    corners(view.out).forEach(([x, y], i) => {
      const [sx, sy] = sourcePoint(view, x, y);
      expect(sx).toBeCloseTo(expected[i]![0]!, 6);
      expect(sy).toBeCloseTo(expected[i]![1]!, 6);
    });
  });

  it("reads a box as three 224-pixel views 1.5 times its size at -20, 0 and 20 degrees", () => {
    expect(readerViews({ cx: 800, cy: 600, size: 300 })).toEqual([
      { cx: 800, cy: 600, size: 450, out: 224, tilt: -20 },
      { cx: 800, cy: 600, size: 450, out: 224, tilt: 0 },
      { cx: 800, cy: 600, size: 450, out: 224, tilt: 20 },
    ]);
  });

  it("can look at a box from one tilt alone", () => {
    expect(readerViews({ cx: 800, cy: 600, size: 300 }, [-20])).toEqual([
      { cx: 800, cy: 600, size: 450, out: 224, tilt: -20 },
    ]);
  });
});
