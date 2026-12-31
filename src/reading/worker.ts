import * as ort from "onnxruntime-web/webgpu";
import type { Reading } from "../tracking/readings";
import { combine, turnChance } from "./combine";
import { DETECTOR_SIZE, ONE_BY_ONE, READER_SIZE, TILTS, readerViews } from "./crop";
import { findBoxes, type Box, type Detection, type Look } from "./finder";
import { createCropper, type Crop, type Cropper } from "./gpu";
import { BATCH, BEHIND, createFrameGate } from "./gate";
import { CATCH_UP, createLine } from "./line";
import type { FromReader, ToReader } from "./protocol";
import { cubeSight } from "./sight";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<ToReader>) => void) | null;
  postMessage: (message: FromReader, transfer?: Transferable[]) => void;
};

interface Pipeline {
  cropper: Cropper;
  reader: ort.InferenceSession;
  detector: ort.InferenceSession;
}

interface Waiting {
  picture: Promise<GPUTexture>;
  at: number;
  onlySight: boolean;
}

type Stored = Omit<Waiting, "picture"> & { texture: GPUTexture };

const fail = (error: unknown) =>
  scope.postMessage({ type: "failed", reason: error instanceof Error ? error.message : String(error) });

async function run(session: ort.InferenceSession, input: GPUBuffer, count: number, out: number) {
  const image = ort.Tensor.fromGpuBuffer(input, { dataType: "float32", dims: [count, 3, out, out] });
  const outputs = await session.run({ image });
  image.dispose();
  return (name: string) => outputs[name]!.data as Float32Array;
}

async function open(readerModel: ArrayBuffer, detectorModel: ArrayBuffer): Promise<Pipeline> {
  if (!navigator.gpu) throw new Error("This browser cannot reach a graphics card (no WebGPU).");
  ort.env.wasm.numThreads = 1;
  ort.env.webgpu.powerPreference = "high-performance";
  const options = { executionProviders: [{ name: "webgpu", preferredLayout: "NHWC" } as const] };
  const reader = await ort.InferenceSession.create(new Uint8Array(readerModel), options);
  const detector = await ort.InferenceSession.create(new Uint8Array(detectorModel), options);
  const device = await ort.env.webgpu.device;
  device.lost.then((info) => fail(`The graphics card was lost: ${info.message}`));
  const pipeline = { cropper: createCropper(device), reader, detector };
  await withBlank(pipeline, async (warm) => {
    for (const frames of [1, BATCH - 1, BATCH, CATCH_UP]) await warm(detector, frames, DETECTOR_SIZE);
    for (const looks of [TILTS.length * BATCH, CATCH_UP]) await warm(reader, looks, READER_SIZE);
  });
  scope.postMessage({
    type: "ready",
    adapter: [device.adapterInfo.vendor, device.adapterInfo.architecture, device.adapterInfo.description]
      .filter(Boolean)
      .join(" "),
  });
  return pipeline;
}

type Warm = (session: ort.InferenceSession, count: number, out: number) => Promise<unknown>;

async function withBlank(pipeline: Pipeline, work: (warm: Warm) => Promise<void>) {
  const frame = new VideoFrame(new Uint8Array(640 * 480 * 4), {
    format: "RGBA",
    codedWidth: 640,
    codedHeight: 480,
    timestamp: 0,
  });
  const blank = await pipeline.cropper.store(frame);
  frame.close();
  try {
    await work((session, count, out) => {
      const crops = Array(count).fill({ texture: blank, view: { cx: 320, cy: 240, size: 200, out, tilt: 0 } });
      return run(session, pipeline.cropper.crop(crops, out), count, out);
    });
  } finally {
    pipeline.cropper.release(blank);
  }
}

const TIMING_ROUNDS = 7;

async function timeBatch(pipeline: Pipeline): Promise<number> {
  const times: number[] = [];
  await withBlank(pipeline, async (warm) => {
    for (let round = 0; round < TIMING_ROUNDS; round++) {
      const started = performance.now();
      await warm(pipeline.detector, BATCH, DETECTOR_SIZE);
      await warm(pipeline.reader, 3 * BATCH, READER_SIZE);
      times.push(performance.now() - started);
    }
  });
  return times.sort((a, b) => a - b)[Math.floor(times.length / 2)]!;
}

const sizeOf = ([first]: readonly Stored[]) => ({ width: first!.texture.width, height: first!.texture.height });

const detectIn =
  ({ cropper, detector }: Pipeline, batch: readonly Stored[]) =>
  async (looks: readonly Look[]): Promise<Detection[]> => {
    const crops = looks.map(({ frame, view }) => ({ texture: batch[frame]!.texture, view }));
    const output = await run(detector, cropper.crop(crops, DETECTOR_SIZE), crops.length, DETECTOR_SIZE);
    const box = output("box");
    const score = output("score");
    return looks.map((_, i) => ({
      box: [box[4 * i]!, box[4 * i + 1]!, box[4 * i + 2]!, box[4 * i + 3]!],
      score: score[i]!,
    }));
  };

async function readStickers({ cropper, reader }: Pipeline, crops: Crop[]) {
  const output = await run(reader, cropper.crop(crops, READER_SIZE), crops.length, READER_SIZE);
  const outputs = { present: output("present"), stickers: output("stickers"), orientation: output("orientation") };
  return { outputs, turning: output("turning") };
}

async function readBatch(pipeline: Pipeline, batch: Stored[], last: Box | null) {
  const size = sizeOf(batch);
  const behind = batch.length >= BEHIND;
  const boxes = await findBoxes(batch.length, last, size, detectIn(pipeline, batch));
  const found = batch.flatMap((waiting, frame) => (boxes[frame] ? [{ waiting, box: boxes[frame] }] : []));
  const seen = batch.map((_, frame) => boxes[frame] ?? null);
  const unseen = batch.map(({ at }) => cubeSight(at, size));
  if (found.length === 0) return { readings: [], boxes: seen, sights: unseen, size, last: null };
  const tilts = found.map((_, k) => (behind ? [ONE_BY_ONE[k % ONE_BY_ONE.length]!] : TILTS));
  const crops: Crop[] = found.flatMap(({ waiting, box }, k) =>
    readerViews(box, tilts[k]).map((view) => ({ texture: waiting.texture, view })),
  );
  const { outputs, turning } = await readStickers(pipeline, crops);
  const readings: Reading[] = found.map(({ waiting }, k) => ({ at: waiting.at, ...combine(outputs, k, tilts[k]) }));
  const sights = new Map(
    readings.map((r, k) => [r.at, cubeSight(r.at, size, found[k]!.box, r, turnChance(turning, k, tilts[k]!.length))]),
  );
  return { readings, boxes: seen, sights: unseen.map((s) => sights.get(s.at) ?? s), size, last: found.at(-1)!.box };
}

let pipeline: Promise<Pipeline> | null = null;
let last: Box | null = null;
let busy = false;
let timeWanted = false;
const line = createLine<Waiting>();
const gate = createFrameGate();
const told = new WeakSet<Waiting>();
const STICKERS_EVERY = 4;
const UPRIGHT = [0];

const stored = (waiting: readonly Waiting[]): Promise<Stored[]> =>
  Promise.all(waiting.map(async ({ picture, at, onlySight }) => ({ texture: await picture, at, onlySight })));

async function lookAhead(ready: Pipeline, { look, passed }: { look: Waiting[]; passed: Waiting[] }) {
  for (const waiting of [...passed, ...look]) told.add(waiting);
  const batch = await stored(look);
  const size = sizeOf(batch);
  const boxes = await findBoxes(batch.length, last, size, detectIn(ready, batch));
  const close = batch.flatMap(({ texture }, i) => {
    const box = i % STICKERS_EVERY === 0 && boxes[i];
    return box ? [{ i, crop: { texture, view: readerViews(box, UPRIGHT)[0]! } }] : [];
  });
  const crops = close.map(({ crop }) => crop);
  const read = crops.length > 0 ? await readStickers(ready, crops) : null;
  const looks = new Map(
    read &&
      close.map(({ i }, k) => [
        i,
        { reading: combine(read.outputs, k, UPRIGHT), turning: turnChance(read.turning, k, UPRIGHT.length) },
      ]),
  );
  const sights = batch.map(({ at }, i) =>
    cubeSight(at, size, boxes[i] ?? undefined, looks.get(i)?.reading, looks.get(i)?.turning),
  );
  scope.postMessage({ type: "cube", sights });
}

async function answer(ready: Pipeline, waiting: Waiting[]) {
  const batch = await stored(waiting);
  const started = performance.now();
  const read = await readBatch(ready, batch, last).finally(() =>
    batch.forEach(({ texture }) => ready.cropper.release(texture)),
  );
  const gpuMs = performance.now() - started;
  last = read.last;
  const wanted = new Set(batch.filter(({ onlySight }) => !onlySight).map(({ at }) => at));
  const readings = read.readings.filter((r) => wanted.has(r.at));
  const boxes = read.boxes.filter((_, i) => !batch[i]!.onlySight);
  const transfer = readings.flatMap((r) => [r.present.buffer, r.stickers.buffer, r.pose.buffer]);
  const { size } = read;
  const sights = read.sights.filter((_, i) => !told.has(waiting[i]!));
  scope.postMessage({ type: "cube", sights });
  if (wanted.size > 0)
    scope.postMessage({ type: "readings", readings, boxes, size, lag: line.waiting(), gpuMs }, transfer);
}

async function pump(ready: Pipeline) {
  if (busy) return;
  busy = true;
  while (true) {
    try {
      if (timeWanted) {
        timeWanted = false;
        scope.postMessage({ type: "timed", ms: await timeBatch(ready), frames: BATCH });
        continue;
      }
      const ahead = line.ahead();
      if (ahead) {
        await lookAhead(ready, ahead);
        continue;
      }
      const batch = line.next();
      if (batch === null) break;
      if (batch === "finished") scope.postMessage({ type: "finished" });
      else await answer(ready, batch);
    } catch (error) {
      fail(error);
    }
  }
  busy = false;
}

scope.onmessage = async ({ data }) => {
  if (data.type === "start") {
    pipeline = open(data.reader, data.detector);
    pipeline.catch(fail);
    return;
  }
  const ready = pipeline && (await pipeline.catch(() => null));
  if (data.type === "time") {
    timeWanted = true;
  } else if (data.type === "frame") {
    const onlySight = data.onlySight ?? false;
    if (ready && gate(data.at, line.waiting(), onlySight || data.spare)) {
      const picture = ready.cropper.store(data.frame).finally(() => data.frame.close());
      line.push({ picture, at: data.at, onlySight }, data.landing);
    } else data.frame.close();
  } else {
    line.finish();
  }
  if (ready) void pump(ready);
  else if (!pipeline) fail("The reader got a message before it was started.");
};
