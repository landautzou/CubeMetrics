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

  it("lands and lifts at the same moments in a dull picture as in a clear one", () => {
    const dulled = ({ width, height, values }: Patch, by: number): Patch => ({
      width,
      height,
      values: values.map((v) => Math.round(40 + by * v)),
    });
    const shifts = [
      ...times(20, (i) => 60 - 2 * i),
      ...times(10, (i) => 20 - 2 * i),
      ...times(30, () => 0),
      ...times(12, (i) => 0.25 * (i + 1) ** 2),
    ];
    const moments = (by: number) => {
      const wrist = createWrist([dulled(LOOK, by)]);
      const said = shifts.map((shift, i) => wrist(i * FRAME, dulled(seen(1, shift), by)));
      const landed = said.find((w) => w.resting)!.since;
      return { landed, lifted: said.at(-1)! };
    };
    const clear = moments(1);
    expect(clear.lifted.resting).toBe(false);
    for (const by of [0.7, 0.5, 0.35]) {
      const dull = moments(by);
      expect(Math.abs(dull.landed - clear.landed)).toBeLessThanOrEqual(1.1 * FRAME);
      expect(dull.lifted.resting).toBe(false);
      expect(Math.abs(dull.lifted.since - clear.lifted.since)).toBeLessThanOrEqual(1.1 * FRAME);
    }
  });

  it("rests and stays resting in a grainy picture", () => {
    let seed = 1;
    const chance = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const grainy = (patch: Patch): Patch => ({
      ...patch,
      values: patch.values.map((v) => Math.round(v + 6 * (chance() + chance() + chance() - 1.5))),
    });
    const wrist = createWrist([LOOK]);
    const said = times(80, (i) => wrist(i * FRAME, grainy(i < 20 ? seen(4, i * 9) : seen(1))));
    expect(said.slice(0, 20).some((w) => w.resting)).toBe(false);
    expect(said.slice(32).every((w) => w.resting)).toBe(true);
    expect(said.at(-1)!.since).toBe(20 * FRAME);
  });

  it("is near its place once it looks about as it did in the rest before the solve, however well that matched", () => {
    const other = seen(4);
    const blend = (part: number): Patch => ({
      ...other,
      values: seen(1).values.map((v, i) => Math.round(part * v + (1 - part) * other.values[i]!)),
    });
    const part = times(100, (i) => i / 100).find((p) => likeness(blend(p), LOOK) >= 0.62)!;
    const wrist = createWrist([LOOK]);
    times(40, (i) => wrist(i * FRAME, blend(part)));
    times(40, (i) => wrist((40 + i) * FRAME, seen(4, i * 9), true));
    expect(wrist(80 * FRAME, seen(4), true).near).toBe(false);
    expect(wrist(81 * FRAME, blend(part), true)).toMatchObject({ resting: false, near: true });

    const clear = createWrist([LOOK]);
    let at = 0;
    const next = (patch: Patch, landing = false) => clear((at += FRAME), patch, landing);
    times(40, () => next(seen(1)));
    times(10, (i) => next(seen(4, i * 9)));
    expect(times(20, () => next(blend(part))).at(-1)!.resting).toBe(true);
    times(10, (i) => next(seen(4, i * 9), true));
    expect(times(12, () => next(blend(part), true)).at(-1)).toMatchObject({ resting: true, near: false });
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

  it("keeps resting through one look that hardly matches, and through a camera that freezes", () => {
    const other = seen(4);
    const faint = seen(1).values.map((v, i) => Math.round(0.3 * v + 0.7 * other.values[i]!));
    const poor = { ...other, values: faint };
    expect(likeness(poor, LOOK)).toBeLessThan(0.5);
    const wrist = createWrist([LOOK]);
    let at = 0;
    const next = (patch: Patch) => wrist((at += FRAME), patch);
    times(40, () => next(seen(1)));
    const near = { ...other, values: seen(1).values.map((v, i) => Math.round((v + other.values[i]!) / 2)) };
    const steps = times(30, (i) => ({
      ...other,
      values: seen(1).values.map((v, k) => Math.round(v + ((near.values[k]! - v) * i) / 30)),
    }));
    expect(steps.every((patch) => next(patch).resting)).toBe(true);
    times(30, () => next(seen(1)));
    at += 900;
    expect(times(20, () => next(seen(1))).every((w) => w.resting)).toBe(true);
    at += 900;
    expect(times(20, () => next(seen(4))).at(-1)).toMatchObject({ resting: false, faded: true });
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
