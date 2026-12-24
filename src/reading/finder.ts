import { DETECTOR_SIZE, type View } from "./crop";

export interface Box {
  cx: number;
  cy: number;
  size: number;
}

export interface Found extends Box {
  sure: number;
}

export interface Detection {
  box: readonly [number, number, number, number];
  score: number;
}

export interface Look {
  frame: number;
  view: View;
}

export type Detect = (looks: readonly Look[]) => Promise<Detection[]>;

export interface FrameSize {
  width: number;
  height: number;
}

const FOUND = 0.5;
const TILE = 720;

const lookAround = (cx: number, cy: number, size: number): View => ({ cx, cy, size, out: DETECTOR_SIZE, tilt: 0 });

const followView = (box: Box) => lookAround(box.cx, box.cy, Math.max(4 * box.size, 400));

function boxIn(view: View, { box: [x0, y0, x1, y1], score }: Detection): Found {
  return {
    cx: view.cx - view.size / 2 + ((x0 + x1) / 2) * view.size,
    cy: view.cy - view.size / 2 + ((y0 + y1) / 2) * view.size,
    size: Math.max(x1 - x0, y1 - y0) * view.size,
    sure: score,
  };
}

function tiles({ width, height }: FrameSize): View[] {
  const first = TILE / 2;
  const last = Math.max(first, width - TILE / 2);
  return [height / 3, (2 * height) / 3].flatMap((cy) =>
    [0, 1, 2, 3].map((k) => lookAround(first + ((last - first) * k) / 3, cy, TILE)),
  );
}

async function follow(looks: Look[], detect: Detect): Promise<(Found | null)[]> {
  if (looks.length === 0) return [];
  const found = await detect(looks);
  return looks.map(({ view }, i) => (found[i]!.score >= FOUND ? boxIn(view, found[i]!) : null));
}

async function search(frame: number, size: FrameSize, detect: Detect): Promise<Found | null> {
  const views = tiles(size);
  const found = await detect(views.map((view) => ({ frame, view })));
  let best = -1;
  found.forEach((detection, i) => {
    if (detection.score > (found[best]?.score ?? 0)) best = i;
  });
  if (best === -1 || found[best]!.score < FOUND) return null;
  const tile = boxIn(views[best]!, found[best]!);
  const [refined] = await follow([{ frame, view: followView(tile) }], detect);
  return refined ?? tile;
}

function nearest(boxes: (Found | null)[], frame: number): Found | null {
  for (let distance = 1; distance < boxes.length; distance++) {
    const box = boxes[frame - distance] ?? boxes[frame + distance];
    if (box) return box;
  }
  return null;
}

export async function findBoxes(
  frames: number,
  last: Box | null,
  size: FrameSize,
  detect: Detect,
): Promise<(Found | null)[]> {
  const all = Array.from({ length: frames }, (_, frame) => frame);
  let boxes: (Found | null)[] = all.map(() => null);
  if (last)
    boxes = await follow(
      all.map((frame) => ({ frame, view: followView(last) })),
      detect,
    );
  if (boxes.every((box) => box === null)) {
    const newest = frames - 1;
    const found = await search(newest, size, detect);
    if (!found) return boxes;
    const others = all.filter((frame) => frame !== newest);
    const followed = await follow(
      others.map((frame) => ({ frame, view: followView(found) })),
      detect,
    );
    boxes = all.map((frame) => (frame === newest ? found : followed[frame]!));
  }
  const lost = all.flatMap((frame) => {
    const around = boxes[frame] ? null : nearest(boxes, frame);
    return around ? [{ frame, view: followView(around) }] : [];
  });
  const retried = await follow(lost, detect);
  lost.forEach(({ frame }, i) => (boxes[frame] = retried[i]!));
  return boxes;
}
