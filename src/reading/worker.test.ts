import type { Crop } from "./gpu";
import type { Box } from "./finder";
import type { FromReader, ToReader } from "./protocol";

interface Picture {
  width: number;
  height: number;
  cube: Box | null;
  colour: number;
}

type Crops = readonly Crop[];

const card = vi.hoisted(() => ({
  stored: new Set<unknown>(),
  most: 0,
  busy: Promise.resolve(),
  copying: Promise.resolve(),
  error: null as Error | null,
  startError: null as Error | null,
  looks: [] as number[][],
}));

vi.mock("./gpu", () => ({
  createCropper: () => ({
    store: async (frame: { displayWidth: number; displayHeight: number; cube?: Box; colour?: number }) => {
      const { displayWidth: width, displayHeight: height, cube = null, colour = 0 } = frame;
      await card.copying;
      const picture = { width, height, cube, colour };
      card.stored.add(picture);
      card.most = Math.max(card.most, card.stored.size);
      return picture;
    },
    release: (picture: unknown) => void card.stored.delete(picture),
    crop: (crops: unknown) => crops,
  }),
}));

vi.mock("onnxruntime-web/webgpu", () => ({
  env: {
    wasm: {},
    webgpu: {
      device: Promise.resolve({
        lost: new Promise(() => {}),
        adapterInfo: { vendor: "test", architecture: "", description: "card" },
      }),
    },
  },
  Tensor: { fromGpuBuffer: (crops: unknown) => ({ crops, dispose: () => {} }) },
  InferenceSession: {
    create: async () => {
      if (card.startError) throw card.startError;
      return {
        run: async ({ image }: { image: { crops: unknown } }) => {
          await card.busy;
          const { error } = card;
          card.error = null;
          if (error) throw error;
          const crops = image.crops as Crops;
          if (crops[0]!.view.out === 224) card.looks.push(crops.map(({ view }) => view.tilt));
          return look(crops);
        },
      };
    },
  },
}));

function look(crops: Crops): Record<string, { data: Float32Array }> {
  const box = new Float32Array(4 * crops.length);
  const score = new Float32Array(crops.length);
  const present = new Float32Array(6 * crops.length);
  const stickers = new Float32Array(378 * crops.length);
  crops.forEach(({ texture, view }, i) => {
    const { cube, colour } = texture as unknown as Picture;
    const left = view.cx - view.size / 2;
    const top = view.cy - view.size / 2;
    const reach = view.size / 2;
    if (cube && Math.abs(cube.cx - view.cx) < reach && Math.abs(cube.cy - view.cy) < reach) {
      score[i] = 0.95;
      const sides = [cube.cx - cube.size / 2 - left, cube.cy - cube.size / 2 - top];
      box.set(
        [...sides, ...sides.map((side) => side + cube.size)].map((side) => side / view.size),
        4 * i,
      );
    }
    present.fill(1, 6 * i, 6 * i + 3);
    for (let s = 0; s < 54; s++) stickers[378 * i + 7 * s + colour] = 1;
  });
  return {
    box: { data: box },
    score: { data: score },
    present: { data: present },
    stickers: { data: stickers },
    orientation: { data: new Float32Array(9 * crops.length) },
    turning: { data: new Float32Array(crops.length).fill(0.25) },
  };
}

const CUBE: Box = { cx: 640, cy: 400, size: 200 };
const FPS_60 = 1000 / 60;

interface Shown {
  cube?: Box | null;
  colour?: number;
  width?: number;
  height?: number;
}

async function worker() {
  const said: FromReader[] = [];
  const scope: { onmessage: ((event: { data: ToReader }) => void) | null; postMessage: (m: FromReader) => void } = {
    onmessage: null,
    postMessage: (message) => void said.push(message),
  };
  vi.stubGlobal("self", scope);
  vi.stubGlobal("navigator", { gpu: {} });
  vi.stubGlobal(
    "VideoFrame",
    class {
      displayWidth = 640;
      displayHeight = 480;
      close() {}
    },
  );
  vi.resetModules();
  await import("./worker");
  const post = (data: ToReader) => scope.onmessage!({ data });
  const close = vi.fn<() => void>();
  const frame = (at: number, shown: Shown = {}, use: { onlySight?: true; spare?: true; landing?: true } = {}) => {
    const { cube = CUBE, colour = 0, width = 1280, height = 720 } = shown;
    const picture = { displayWidth: width, displayHeight: height, cube, colour, close };
    post({ type: "frame", frame: picture as unknown as VideoFrame, at, ...use });
  };
  const of = <T extends FromReader["type"]>(type: T) =>
    said.filter((m): m is Extract<FromReader, { type: T }> => m.type === type);
  return {
    said,
    of,
    post,
    frame,
    close,
    start: () => post({ type: "start", reader: new ArrayBuffer(1), detector: new ArrayBuffer(1) }),
    readTimes: () => of("readings").flatMap((m) => m.readings.map((r) => r.at)),
    sightTimes: () => of("cube").flatMap((m) => m.sights.map((s) => s.at)),
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function ready() {
  const made = await worker();
  made.start();
  await settle();
  expect(made.said).toEqual([{ type: "ready", adapter: "test card" }]);
  card.looks = [];
  return made;
}

function holdCard() {
  let free = () => {};
  card.busy = new Promise((resolve) => (free = resolve));
  return () => free();
}

function holdCopies() {
  let free = () => {};
  card.copying = new Promise((resolve) => (free = resolve));
  return () => free();
}

const times = (from: number, count: number, every = FPS_60) =>
  Array.from({ length: count }, (_, i) => from + i * every);
const colourOf = (stickers: Float32Array) => stickers.subarray(0, 7).indexOf(1);

beforeEach(() => {
  card.stored.clear();
  card.most = 0;
  card.busy = Promise.resolve();
  card.copying = Promise.resolve();
  card.error = null;
  card.startError = null;
});
afterEach(() => vi.unstubAllGlobals());

describe("the reader", () => {
  it("answers a batch with each frame's own reading, box and sight, in order, and lets the pictures go", async () => {
    const { frame, of, close } = await ready();
    const at = times(0, 8);
    at.forEach((t, i) => frame(t, { cube: { ...CUBE, cx: 600 + 10 * i }, colour: i % 6 }));
    await settle();
    const [message] = of("readings");
    expect(message!.readings.map((r) => [r.at, colourOf(r.stickers)])).toEqual(at.map((t, i) => [t, i % 6]));
    expect(message!.boxes.map((box) => box && Math.round(box.cx))).toEqual(at.map((_, i) => 600 + 10 * i));
    expect(of("cube")[0]!.sights.map((s) => [s.at, Math.round(s.cube!.x), s.turning])).toEqual(
      at.map((t, i) => [t, 600 + 10 * i, 0.25]),
    );
    expect(close).toHaveBeenCalledTimes(8);
    expect(card.stored.size).toBe(0);
  });

  it("keeps readings with their own frames when the cube is missing from some of the batch", async () => {
    const { frame, of } = await ready();
    const at = times(0, 8);
    at.forEach((t, i) => frame(t, { cube: i === 2 || i === 5 ? null : CUBE, colour: i % 6 }));
    await settle();
    const [message] = of("readings");
    const seen = at.flatMap((t, i) => (i === 2 || i === 5 ? [] : [[t, i % 6]]));
    expect(message!.readings.map((r) => [r.at, colourOf(r.stickers)])).toEqual(seen);
    expect(message!.boxes.map((box) => box !== null)).toEqual(at.map((_, i) => i !== 2 && i !== 5));
    expect(of("cube")[0]!.sights.map((s) => s.cube !== null)).toEqual(at.map((_, i) => i !== 2 && i !== 5));
  });

  it("says a batch without a cube has none, and reads the cube again when it comes back somewhere else", async () => {
    const { frame, of } = await ready();
    for (const [from, cube] of [
      [0, CUBE],
      [200, null],
      [400, { cx: 200, cy: 200, size: 150 }],
    ] as const) {
      times(from, 8).forEach((t) => frame(t, { cube }));
      await settle();
    }
    expect(of("readings").map((m) => m.readings.length)).toEqual([8, 0, 8]);
    expect(of("readings")[1]!.boxes).toEqual(Array(8).fill(null));
    expect(of("readings")[2]!.boxes[0]!.cx).toBeCloseTo(200, 3);
  });

  it("reads the cube after the camera changes its picture size", async () => {
    const { frame, of } = await ready();
    times(0, 8).forEach((t) => frame(t, { cube: { cx: 1100, cy: 600, size: 150 } }));
    times(200, 8).forEach((t) => frame(t, { width: 640, height: 480, cube: { cx: 100, cy: 100, size: 80 } }));
    await settle();
    expect(of("readings")[1]).toMatchObject({ size: { width: 640, height: 480 } });
    expect(of("readings")[1]!.readings).toHaveLength(8);
  });

  it("tells the hands-free timer about cube-only frames, and keeps them out of a solve's readings", async () => {
    const { frame, readTimes, sightTimes, of } = await ready();
    const at = times(0, 8);
    at.forEach((t, i) => frame(t, {}, i < 5 ? { onlySight: true } : {}));
    await settle();
    expect(sightTimes()).toEqual(at);
    expect(readTimes()).toEqual(at.slice(5));
    expect(of("readings")[0]!.boxes).toHaveLength(3);
    times(500, 8).forEach((t) => frame(t, {}, { onlySight: true }));
    await settle();
    expect(of("readings")).toHaveLength(1);
  });

  it("reads what is waiting before it says finished, and nothing sent later", async () => {
    const { frame, post, said, readTimes } = await ready();
    times(0, 3).forEach((t) => frame(t));
    post({ type: "finish" });
    times(100, 9).forEach((t) => frame(t));
    await settle();
    expect(said.slice(1).map((m) => m.type)).toEqual(["cube", "readings", "finished", "cube", "readings"]);
    expect(readTimes()).toEqual([...times(0, 3), ...times(100, 9)]);
  });

  it("reads a cancelled start and a quick restart apart, with a finish for each", async () => {
    const { frame, post, said, of } = await ready();
    const free = holdCard();
    times(0, 10).forEach((t) => frame(t));
    post({ type: "finish" });
    times(300, 5).forEach((t) => frame(t));
    post({ type: "finish" });
    free();
    await settle();
    const order = said.slice(1).filter((m) => m.type !== "cube");
    expect(order.map((m) => (m.type === "readings" ? m.readings.length : m.type))).toEqual([
      8,
      2,
      "finished",
      5,
      "finished",
    ]);
    expect(of("finished")).toHaveLength(2);
  });

  async function minuteOnSlowCard(use: { onlySight?: true; spare?: true }) {
    const { frame, sightTimes } = await ready();
    let late = 0;
    let free = holdCard();
    for (const from of times(0, 90, 40 * FPS_60)) {
      const at = times(from, 40);
      at.forEach((t) => frame(t, {}, use));
      const was = sightTimes().length;
      free();
      free = holdCard();
      await settle();
      const read = sightTimes().slice(was);
      if (read.length > 0) late = Math.max(late, at.at(-1)! - read[0]!);
    }
    free();
    return { late, held: card.most, gaps: sightTimes().map((t, i, all) => (i === 0 ? 0 : t - all[i - 1]!)) };
  }

  it.each([{ onlySight: true }, { spare: true }] as const)(
    "stays close behind the camera on a slow computer between solves, with frames %o",
    async (use) => {
      const { late, held, gaps } = await minuteOnSlowCard(use);
      expect(late).toBeLessThan(6_000);
      expect(held).toBeLessThan(100);
      expect(Math.max(...gaps)).toBeLessThan(101);
    },
  );

  it("keeps every frame of a solve while it is little more than a second behind", async () => {
    const { frame, readTimes } = await ready();
    const free = holdCard();
    const at = times(0, 80);
    at.forEach((t) => frame(t));
    free();
    await settle();
    expect(readTimes()).toEqual(at);
  });

  it("looks for the cube at the landing before the frames that wait, tells each sight once, and still reads all", async () => {
    const { frame, said, readTimes, sightTimes, of } = await ready();
    const at = times(0, 64);
    const free = holdCard();
    at.slice(0, 48).forEach((t) => frame(t));
    at.slice(48).forEach((t) => frame(t, { cube: { ...CUBE, cy: 600 } }, { landing: true }));
    await settle();
    free();
    await settle();
    expect(sightTimes()).toEqual([...at.slice(0, 8), ...at.slice(40)]);
    const ahead = of("cube")[1]!.sights;
    expect(ahead).toHaveLength(24);
    expect(ahead.map((s) => Math.round(s.cube!.y))).toEqual(at.slice(40).map((_, i) => (i < 8 ? 400 : 600)));
    expect(ahead.map((s) => s.plain)).toEqual(ahead.map((_, i) => (i % 4 === 0 ? 1 : null)));
    expect(ahead.map((s) => s.turning)).toEqual(ahead.map((_, i) => (i % 4 === 0 ? 0.25 : 0)));
    expect(
      said
        .filter((m) => m.type !== "ready")
        .map((m) => m.type)
        .slice(0, 4),
    ).toEqual(["cube", "readings", "cube", "cube"]);
    expect(readTimes()).toEqual(at);
    expect(card.stored.size).toBe(0);
  });

  it("keeps 30 frames a second of a solve on a slow computer, and catches up afterwards", async () => {
    const { frame, post, of, readTimes } = await ready();
    const free = holdCard();
    times(0, 900).forEach((t) => frame(t));
    post({ type: "finish" });
    expect(of("readings")).toHaveLength(0);
    free();
    await settle();
    expect(readTimes().length).toBeGreaterThanOrEqual(450);
    expect(of("finished")).toHaveLength(1);
  });

  it("looks three ways at each frame while it keeps up, and one way in turn once two batches wait", async () => {
    const { frame, readTimes, of } = await ready();
    const at = times(0, 32);
    const free = holdCard();
    at.forEach((t, i) => frame(t, { colour: i % 6 }));
    free();
    await settle();
    expect(card.looks).toEqual([Array(8).fill([-20, 0, 20]).flat(), Array(6).fill([0, -20, 0, 20]).flat()]);
    expect(readTimes()).toEqual(at);
    expect(of("readings").flatMap((m) => m.readings.map((r) => colourOf(r.stickers)))).toEqual(at.map((_, i) => i % 6));
    times(1_000, 8).forEach((t) => frame(t));
    await settle();
    expect(card.looks.at(-1)).toHaveLength(24);
    expect(new Set(card.looks.at(-1)!.slice(0, 3))).toEqual(new Set([-20, 0, 20]));
  });

  it("lets a camera frame go only once its picture is copied", async () => {
    const { frame, close, readTimes } = await ready();
    const copied = holdCopies();
    const at = times(0, 8);
    at.forEach((t) => frame(t));
    await settle();
    expect(close).not.toHaveBeenCalled();
    expect(readTimes()).toEqual([]);
    copied();
    await settle();
    expect(close).toHaveBeenCalledTimes(8);
    expect(readTimes()).toEqual(at);
  });

  it("reads a frame that comes twice once", async () => {
    const { frame, readTimes, close } = await ready();
    const at = times(0, 8);
    at.slice(0, 7).forEach((t) => frame(t));
    frame(at[6]!);
    frame(at[7]!);
    await settle();
    expect(readTimes()).toEqual(at);
    expect(close).toHaveBeenCalledTimes(9);
  });

  it("reads a camera whose clock starts again after it was turned off and on", async () => {
    const { frame, readTimes } = await ready();
    times(90_000, 8).forEach((t) => frame(t));
    times(0, 8).forEach((t) => frame(t));
    await settle();
    expect(readTimes()).toEqual([...times(90_000, 8), ...times(0, 8)]);
  });

  it("waits for a paused camera, and reads on when it comes back", async () => {
    const { frame, readTimes } = await ready();
    times(0, 5).forEach((t) => frame(t));
    await settle();
    expect(readTimes()).toEqual([]);
    times(4_000, 3).forEach((t) => frame(t));
    await settle();
    expect(readTimes()).toEqual([...times(0, 5), ...times(4_000, 3)]);
  });

  it("times itself between batches without losing a frame", async () => {
    const { frame, post, of, readTimes } = await ready();
    const free = holdCard();
    const at = times(0, 16);
    at.slice(0, 8).forEach((t) => frame(t));
    post({ type: "time" });
    at.slice(8).forEach((t) => frame(t));
    free();
    await settle();
    expect(of("timed")).toEqual([{ type: "timed", ms: expect.any(Number), frames: 8 }]);
    expect(readTimes()).toEqual(at);
  });

  it("says why when one batch fails, lets its pictures go, and reads the next ones and the finish", async () => {
    const { frame, post, of, readTimes } = await ready();
    const free = holdCard();
    times(0, 10).forEach((t) => frame(t));
    post({ type: "finish" });
    card.error = new Error("out of memory");
    free();
    await settle();
    expect(of("failed")).toEqual([{ type: "failed", reason: "out of memory" }]);
    expect(of("finished")).toHaveLength(1);
    times(300, 8).forEach((t) => frame(t));
    await settle();
    expect(readTimes()).toEqual([...times(8 * FPS_60, 2), ...times(300, 8)]);
    expect(card.stored.size).toBe(0);
  });

  it("says once why it could not start, and still closes every frame", async () => {
    card.startError = new Error("not a model");
    const { start, frame, post, said, close } = await worker();
    start();
    times(0, 8).forEach((t) => frame(t));
    post({ type: "finish" });
    await settle();
    expect(said).toEqual([{ type: "failed", reason: "not a model" }]);
    expect(close).toHaveBeenCalledTimes(8);
  });
});
