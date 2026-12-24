import { findBoxes, type Box, type Detection, type Look } from "./finder";

const FRAME = { width: 2560, height: 1440 };

function detector(cubes: (Box | null)[]) {
  const calls: Look[][] = [];
  const detect = async (looks: readonly Look[]): Promise<Detection[]> => {
    calls.push([...looks]);
    return looks.map(({ frame, view }) => {
      const cube = cubes[frame];
      const left = view.cx - view.size / 2;
      const top = view.cy - view.size / 2;
      const inside = cube && Math.abs(cube.cx - view.cx) < view.size / 2 && Math.abs(cube.cy - view.cy) < view.size / 2;
      if (!cube || !inside) return { box: [0.4, 0.4, 0.6, 0.6], score: 0.1 };
      return {
        box: [
          (cube.cx - cube.size / 2 - left) / view.size,
          (cube.cy - cube.size / 2 - top) / view.size,
          (cube.cx + cube.size / 2 - left) / view.size,
          (cube.cy + cube.size / 2 - top) / view.size,
        ],
        score: 0.9,
      };
    });
  };
  return { calls, detect };
}

const near = (boxes: (Box | null)[]) =>
  boxes.map(
    (box) =>
      box && {
        cx: expect.closeTo(box.cx, 6),
        cy: expect.closeTo(box.cy, 6),
        size: expect.closeTo(box.size, 6),
        sure: 0.9,
      },
  );

describe("the finder", () => {
  it("looks over the tiles of the newest frame when it has no box, then follows the box it found", async () => {
    const cube = { cx: 1500, cy: 900, size: 200 };
    const { calls, detect } = detector([cube, cube, cube]);

    const boxes = await findBoxes(3, null, FRAME, detect);

    expect(calls[0]!.map(({ frame, view }) => [frame, view.cx, view.cy, view.size, view.out, view.tilt])).toEqual(
      [480, 960].flatMap((cy) => [360, 360 + 1840 / 3, 360 + 3680 / 3, 2200].map((cx) => [2, cx, cy, 720, 320, 0])),
    );
    expect(boxes).toEqual(near([cube, cube, cube]));
  });

  it("follows the last box in every frame with one look each when it has one", async () => {
    const cubes = [
      { cx: 1500, cy: 900, size: 200 },
      { cx: 1520, cy: 880, size: 210 },
      { cx: 1540, cy: 870, size: 190 },
    ];
    const { calls, detect } = detector(cubes);

    const boxes = await findBoxes(3, { cx: 1490, cy: 905, size: 205 }, FRAME, detect);

    expect(calls).toHaveLength(1);
    expect(calls[0]).toEqual(
      [0, 1, 2].map((frame) => ({ frame, view: { cx: 1490, cy: 905, size: 820, out: 320, tilt: 0 } })),
    );
    expect(boxes).toEqual(near(cubes));
  });

  it("follows a small box with a look at least 400 pixels wide", async () => {
    const cube = { cx: 700, cy: 500, size: 60 };
    const { calls, detect } = detector([cube]);

    await findBoxes(1, { cx: 700, cy: 500, size: 50 }, FRAME, detect);

    expect(calls[0]![0]!.view.size).toBe(400);
  });

  it("finds no box when no tile sees the cube", async () => {
    const { detect } = detector([null, null]);

    expect(await findBoxes(2, { cx: 700, cy: 500, size: 200 }, FRAME, detect)).toEqual([null, null]);
  });

  it("looks again around a neighbouring frame's box for a frame it lost", async () => {
    const cubes = [
      { cx: 1600, cy: 700, size: 200 },
      { cx: 1350, cy: 700, size: 200 },
    ];
    const { detect } = detector(cubes);

    const boxes = await findBoxes(2, { cx: 1000, cy: 700, size: 200 }, FRAME, detect);

    expect(boxes).toEqual(near(cubes));
  });
});
