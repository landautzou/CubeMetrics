import type { CubeSight } from "../hands/cube";
import type { Reading } from "../tracking/readings";
import type { FrameSize, Found } from "./finder";

const SURE = 0.9;
const SEEN = 0.5;
const COLOURS = 7;
const MEASURED_HEIGHT = 720;

function plainness({ present, stickers }: Pick<Reading, "present" | "stickers">): number | null {
  let faces = 0;
  let same = 0;
  present.forEach((seen, face) => {
    if (seen <= SEEN) return;
    faces++;
    const counts = Array<number>(COLOURS).fill(0);
    for (let s = face * 9; s < face * 9 + 9; s++) {
      const chances = stickers.subarray(s * COLOURS, (s + 1) * COLOURS);
      counts[chances.indexOf(Math.max(...chances))]!++;
    }
    same += Math.max(...counts);
  });
  return faces === 0 ? null : same / (9 * faces);
}

export function cubeSight(
  at: number,
  { height }: FrameSize,
  box?: Found,
  reading?: Pick<Reading, "present" | "stickers">,
  turning = 0,
): CubeSight {
  if (!box || box.sure <= SURE) return { at, cube: null, turning: 0, plain: null };
  const scale = MEASURED_HEIGHT / height;
  return { at, cube: { x: box.cx * scale, y: box.cy * scale }, turning, plain: reading ? plainness(reading) : null };
}
