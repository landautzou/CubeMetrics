import { smallPicture } from "./smallPicture";

function frame(
  format: VideoPixelFormat | null,
  width: number,
  bytesPerPixel: number,
  value: (x: number) => number[],
  height = (width * 9) / 16,
) {
  return {
    format,
    visibleRect: { x: 0, y: 0, width, height },
    allocationSize: ({ rect }: { rect: DOMRectInit }) => rect.width! * rect.height! * bytesPerPixel,
    copyTo: async (into: Uint8Array, { rect }: { rect: DOMRectInit }) => {
      for (let y = 0; y < rect.height!; y++)
        for (let x = 0; x < rect.width!; x++) into.set(value(rect.x! + x), (y * rect.width! + x) * bytesPerPixel);
      return [{ offset: 0, stride: rect.width! * bytesPerPixel }];
    },
  } as unknown as VideoFrame;
}
const AREA = { x: 10, y: 5, width: 3, height: 2 };

describe("the small brightness picture the wrists are read from", () => {
  it("averages each 4 by 4 block of a 1280 wide frame, and each 8 by 8 of a 2560 wide one", async () => {
    const hd = await smallPicture(
      frame("NV12", 1280, 1, (x) => [Math.floor(x / 4) + (x % 2 ? 2 : 0)]),
      AREA,
    );
    expect(hd).toEqual({ width: 3, height: 2, values: Uint8Array.from([11, 12, 13, 11, 12, 13]) });
    const big = await smallPicture(
      frame("NV12", 2560, 1, (x) => [Math.floor(x / 8)]),
      AREA,
    );
    expect([...big!.values]).toEqual([10, 11, 12, 10, 11, 12]);
  });

  it("reads an upright phone's picture in blocks of the same size, and nothing past its narrow side", async () => {
    const upright = frame("NV12", 720, 1, (x) => [Math.floor(x / 4)], 1280);
    expect([...(await smallPicture(upright, AREA))!.values]).toEqual([10, 11, 12, 10, 11, 12]);
    expect((await smallPicture(upright, { ...AREA, y: 300 }))!.height).toBe(2);
    expect(await smallPicture(upright, { ...AREA, x: 179 })).toBeNull();
  });

  it("works out the brightness of colour frames", async () => {
    const blue = await smallPicture(
      frame("BGRX", 1280, 4, () => [200, 0, 0, 255]),
      AREA,
    );
    expect([...blue!.values]).toEqual(Array(6).fill(23));
  });

  it("gives nothing for a format or a size it cannot read", async () => {
    expect(
      await smallPicture(
        frame(null, 1280, 1, () => [0]),
        AREA,
      ),
    ).toBeNull();
    expect(
      await smallPicture(
        frame("NV12", 1000, 1, () => [0]),
        AREA,
      ),
    ).toBeNull();
  });
});
