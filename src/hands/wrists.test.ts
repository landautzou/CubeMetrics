import { createWrist, likeness, SEARCH, type Patch } from "./wrists";

const WIDTH = 24;
const HEIGHT = 16;
const FRAME = 1000 / 60;

function picture(seed: number, shift = 0, size = 0): Patch {
  const width = WIDTH + 2 * size;
  const height = HEIGHT + 2 * size;
  const values = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const [px, py] = [x - size + shift, y - size];
      values[y * width + x] = 128 + 50 * Math.sin((px * seed) / 5) + 40 * Math.cos((py * (seed + 1)) / 4 + px / 9);
    }
  return { width, height, values };
}
const LOOK = picture(1);
const seen = (seed: number, shift = 0) => picture(seed, shift, SEARCH);

function watch(frames: { seed: number; shift?: number }[]) {
  const wrist = createWrist([LOOK]);
  return frames.map(({ seed, shift }, i) => wrist(i * FRAME, seen(seed, shift)));
}
const times = <T>(n: number, make: (i: number) => T) => Array.from({ length: n }, (_, i) => make(i));

describe("a wrist in its zone", () => {
  it("is found even when it rests a few pixels from where it was learned, and an empty zone is not mistaken for it", () => {
    expect(likeness(seen(1, 6), LOOK)).toBeGreaterThan(0.99);
    expect(likeness(seen(4), LOOK)).toBeLessThan(0.5);
  });

  it("rests once still for 80 ms, counted from the landing, and leaves at the first moving frame", () => {
    const away = times(20, (i) => ({ seed: 4, shift: i * 9 }));
    const resting = times(30, () => ({ seed: 1 }));
    const lifting = times(5, (i) => ({ seed: 1, shift: 12 * (i + 1) }));
    const said = watch([...away, ...resting, ...lifting]);
    expect(said[22]!.resting).toBe(false);
    expect(said[27]).toEqual({ resting: true, since: 20 * FRAME });
    expect(said[49]!.resting).toBe(true);
    expect(said[51]).toEqual({ resting: false, since: 50 * FRAME });
  });

  it("says a wrist that stops being recognised without moving has faded, not lifted, until it moves", () => {
    const wrist = createWrist([LOOK]);
    const other = seen(4);
    const blend = (part: number): Patch => {
      const values = seen(1).values.map((v, i) => part * v + (1 - part) * other.values[i]!);
      return { ...other, values };
    };
    let at = 0;
    const next = (patch: Patch) => wrist((at += FRAME), patch);
    times(20, () => next(seen(1)));
    const fading = times(120, (i) => next(blend(1 - i / 120)));
    expect(fading[5]!.resting).toBe(true);
    expect(fading.at(-1)).toMatchObject({ resting: false, faded: true });
    const leaving = times(3, (i) => next(seen(4, 12 * (i + 1))));
    expect(leaving.at(-1)!.resting).toBe(false);
    expect(leaving.at(-1)).not.toHaveProperty("faded");
  });

  it("does not rest on a still zone without a wrist, or lift because of one odd frame", () => {
    expect(watch(times(60, () => ({ seed: 4 }))).some((w) => w.resting)).toBe(false);
    const odd = watch([
      ...times(30, () => ({ seed: 1 })),
      { seed: 1, shift: 1 },
      ...times(30, () => ({ seed: 1, shift: 1 })),
    ]);
    expect(odd.slice(10).every((w) => w.resting)).toBe(true);
  });
});
