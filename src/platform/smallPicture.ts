import { SMALL_WIDTH, type Zone } from "../hands/places";
import type { Patch } from "../hands/wrists";

const COLOUR: Partial<Record<VideoPixelFormat, readonly [number, number, number]>> = {
  RGBA: [0, 1, 2],
  RGBX: [0, 1, 2],
  BGRA: [2, 1, 0],
  BGRX: [2, 1, 0],
};
const BRIGHTNESS_FIRST: readonly (VideoPixelFormat | null)[] = ["NV12", "I420", "I420A", "I422", "I444"];

export function shrink(
  bytes: Uint8Array,
  { offset, stride }: PlaneLayout,
  small: { width: number; height: number },
  block: number,
  colour?: readonly [number, number, number],
): Patch {
  const values = new Uint8Array(small.width * small.height);
  for (let y = 0; y < small.height; y++) {
    for (let x = 0; x < small.width; x++) {
      let sum = 0;
      for (let row = y * block; row < (y + 1) * block; row++) {
        const start = offset + row * stride;
        for (let col = x * block; col < (x + 1) * block; col++) {
          if (!colour) sum += bytes[start + col]!;
          else {
            const pixel = start + 4 * col;
            const [r, g, b] = colour;
            sum += 0.299 * bytes[pixel + r]! + 0.587 * bytes[pixel + g]! + 0.114 * bytes[pixel + b]!;
          }
        }
      }
      values[y * small.width + x] = Math.round(sum / (block * block));
    }
  }
  return { ...small, values };
}

export async function smallPicture(frame: VideoFrame, area: Zone): Promise<Patch | null> {
  const { format } = frame;
  const seen = frame.visibleRect;
  const block = Math.max(seen?.width ?? 0, seen?.height ?? 0) / SMALL_WIDTH;
  const colour = format ? COLOUR[format] : undefined;
  if (!seen || !Number.isInteger(block) || block % 2 !== 0) return null;
  if (!colour && !BRIGHTNESS_FIRST.includes(format)) return null;
  if ((area.x + area.width) * block > seen.width || (area.y + area.height) * block > seen.height) return null;
  const rect = {
    x: seen.x + area.x * block,
    y: seen.y + area.y * block,
    width: area.width * block,
    height: area.height * block,
  };
  const bytes = new Uint8Array(frame.allocationSize({ rect }));
  const [plane] = await frame.copyTo(bytes, { rect });
  return shrink(bytes, plane!, { width: area.width, height: area.height }, block, colour);
}
