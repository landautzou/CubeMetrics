import { createCropper } from "./gpu";

interface Held {
  size: number;
  usage: number;
  destroy: () => void;
}

const STORAGE = 128;

function device() {
  const held = new Set<Held>();
  const pictures: object[] = [];
  const pass = { setPipeline: () => {}, setBindGroup: () => {}, dispatchWorkgroups: () => {}, end: () => {} };
  const card = {
    createShaderModule: () => ({}),
    createComputePipeline: () => ({ getBindGroupLayout: () => ({}) }),
    createBuffer: ({ size, usage }: { size: number; usage: number }) => {
      const buffer: Held = { size, usage, destroy: () => void held.delete(buffer) };
      held.add(buffer);
      return buffer;
    },
    createBindGroup: () => ({}),
    createCommandEncoder: () => ({ beginComputePass: () => pass, finish: () => ({}) }),
    createTexture: ({ size: [width, height] }: { size: [number, number] }) => ({ width, height }),
    queue: {
      writeBuffer: () => {},
      submit: () => {},
      writeTexture: ({ texture }: { texture: object }, bytes: Uint8Array, { bytesPerRow }: { bytesPerRow: number }) =>
        void pictures.push({ texture, how: "bytes", first: bytes[0], bytesPerRow }),
      copyExternalImageToTexture: (_: unknown, { texture }: { texture: object }) =>
        void pictures.push({ texture, how: "frame" }),
    },
  };
  const megabytes = () =>
    [...held].filter(({ usage }) => usage & STORAGE).reduce((sum, { size }) => sum + size, 0) / 1e6;
  return { card: card as unknown as GPUDevice, held, megabytes, pictures };
}

const crops = (count: number, out: number) =>
  Array.from({ length: count }, () => ({
    texture: { createView: () => ({}) } as unknown as GPUTexture,
    view: { cx: 0, cy: 0, size: 200, out, tilt: 0 },
  }));

const shown = (colour: number, copyTo?: () => Promise<never>) =>
  ({
    displayWidth: 640,
    displayHeight: 480,
    copyTo:
      copyTo ??
      (async (bytes: Uint8Array, { format }: { format: string }) => {
        expect([bytes.length, format]).toEqual([640 * 480 * 4, "RGBA"]);
        bytes.fill(colour);
      }),
  }) as unknown as VideoFrame;

describe("the cropper", () => {
  it("hands frames to the card as bytes, each with its own picture, even when several are copied at once", async () => {
    const { card, pictures } = device();
    const cropper = createCropper(card);
    const stored = await Promise.all([10, 20, 30].map((colour) => cropper.store(shown(colour))));
    expect(pictures).toEqual(
      stored.map((texture, i) => ({ texture, how: "bytes", first: 10 * (i + 1), bytesPerRow: 2560 })),
    );
    expect(new Set(stored).size).toBe(3);
    cropper.release(stored[0]!);
    expect(await cropper.store(shown(40))).toBe(stored[0]);
  });

  it("lets the browser copy a frame whose bytes it will not give", async () => {
    const { card, pictures } = device();
    const cropper = createCropper(card);
    const texture = await cropper.store(shown(0, () => Promise.reject(new Error("no such format"))));
    expect(pictures).toEqual([{ texture, how: "frame" }]);
  });

  it("does not pile up graphics memory when every batch has another size", () => {
    const { card, megabytes } = device();
    const cropper = createCropper(card);
    for (let count = 1; count <= 72; count++) cropper.crop(crops(count, 320), 320);
    expect(megabytes()).toBeLessThan(400);
  });

  it("keeps using the same memory for the sizes that come back", () => {
    const { card, held } = device();
    const cropper = createCropper(card);
    const detect = cropper.crop(crops(8, 320), 320);
    const read = cropper.crop(crops(24, 224), 224);
    for (let round = 0; round < 5; round++) {
      cropper.crop(crops(round + 1, 320), 320);
      expect(cropper.crop(crops(8, 320), 320)).toBe(detect);
      expect(cropper.crop(crops(24, 224), 224)).toBe(read);
    }
    expect(held.has(detect as unknown as Held)).toBe(true);
  });
});
