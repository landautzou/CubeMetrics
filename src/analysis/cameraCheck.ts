import type { Box, FrameSize } from "../reading/finder";
import type { HeldCamera } from "../tracking/naming";
import type { Reading } from "../tracking/readings";

export interface CameraLook {
  frames: readonly number[];
  size: FrameSize | null;
  boxes: readonly (Box | null)[];
  readings: readonly Reading[];
}

export interface Finding {
  good: boolean;
  text: string;
}

export const CHECK_MS = 2000;

const LEAST_FPS = 30;
const LEAST_LONG = 1280;
const LEAST_SHORT = 720;
const LEAST_FOUND = 0.5;
const SMALLEST = 0.12;
const LARGEST = 0.6;
const LARGEST_UPRIGHT = 0.9;
const OFF_CENTRE = 0.3;
const LEAST_SURE = 0.65;
const COLOURS = 7;

const median = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const percent = (share: number) => `${Math.round(share * 100)}%`;

function sureness({ present, stickers }: Reading): number | null {
  const tops: number[] = [];
  present.forEach((seen, face) => {
    if (seen <= 0.5) return;
    for (let s = face * 9; s < face * 9 + 9; s++)
      tops.push(Math.max(...stickers.subarray(s * COLOURS, (s + 1) * COLOURS)));
  });
  return tops.length === 0 ? null : tops.reduce((sum, top) => sum + top, 0) / tops.length;
}

function rate(frames: readonly number[]): Finding {
  const fps = Math.round(((frames.length - 1) * 1000) / (frames.at(-1)! - frames[0]!));
  return fps >= LEAST_FPS
    ? { good: true, text: `The camera gives ${fps} frames a second.` }
    : {
        good: false,
        text: `The camera gives ${fps} frames a second, under ${LEAST_FPS}, so quick turns blur together. Close games and other programs that use the graphics card or the camera, and add light: many webcams slow down in a dim room.`,
      };
}

function resolution({ width, height }: FrameSize): Finding {
  const enough = Math.max(width, height) >= LEAST_LONG && Math.min(width, height) >= LEAST_SHORT;
  return enough
    ? { good: true, text: `Each picture is ${width}×${height}.` }
    : {
        good: false,
        text: `Each picture is ${width}×${height}, too few pixels to read the stickers well. Use a camera, or a camera setting, that gives at least 1280×720.`,
      };
}

function placement(boxes: readonly Box[], { width, height }: FrameSize): Finding[] {
  const upright = height > width;
  const size = median(boxes.map((box) => box.size)) / width;
  const smallest = (SMALLEST * Math.max(width, height)) / width;
  const across = median(boxes.map((box) => box.cx)) / width - 0.5;
  const down = median(boxes.map((box) => box.cy)) / height - 0.5;
  const fills = `The cube fills ${percent(size)} of the picture's width`;
  const centred = Math.max(Math.abs(across), Math.abs(down)) <= OFF_CENTRE;
  return [
    size < smallest
      ? {
          good: false,
          text: `${fills}, too little to read the stickers. Move the camera closer, or hold the cube nearer to it.`,
        }
      : size > (upright ? LARGEST_UPRIGHT : LARGEST)
        ? { good: false, text: `${fills}, so turns leave the picture. Move the camera back.` }
        : { good: true, text: `${fills}.` },
    centred
      ? { good: true, text: "The cube is near the middle of the picture." }
      : {
          good: false,
          text: "The cube is near the edge of the picture, where a turning hand takes it out of view. Aim the camera at where you hold the cube.",
        },
  ];
}

function stickers(readings: readonly Reading[]): Finding {
  const sure = median(readings.map(sureness).filter((s) => s !== null));
  return sure >= LEAST_SURE
    ? { good: true, text: `The reader is ${percent(sure)} sure of the stickers it sees.` }
    : {
        good: false,
        text: `The reader is only ${percent(sure)} sure of the stickers it sees. Add light in front of you, and keep bright lights from shining off the cube.`,
      };
}

export function checkCamera({ frames, size, boxes, readings }: CameraLook): Finding[] {
  if (frames.length < 2 || size === null)
    return [
      { good: false, text: "The camera gave no pictures. Check that it is on and that no other program is using it." },
    ];
  const found = boxes.filter((box) => box !== null);
  const seen = `The cube was found in ${found.length} of ${boxes.length} frames.`;
  if (found.length < LEAST_FOUND * boxes.length)
    return [
      rate(frames),
      resolution(size),
      { good: false, text: `${seen} Hold it up in front of the camera, in good light.` },
    ];
  return [rate(frames), resolution(size), { good: true, text: seen }, ...placement(found, size), stickers(readings)];
}

const NOT_LEARNED = "The camera position was not learned:";

export function holdFinding(held: HeldCamera): Finding {
  if (held.ok)
    return { good: true, text: "Camera position learned from this hold, and used to name turns from now on." };
  const why = {
    short: "the cube was clear in too few pictures. Keep it in view for the whole 2 seconds.",
    moving: "the cube moved. Hold it still for the whole 2 seconds.",
    turned: "hold the cube white on top with green facing you, so the camera sees white and blue.",
  }[held.why];
  return { good: false, text: `${NOT_LEARNED} ${why}` };
}
