export const TILTS = [-20, 0, 20] as const;
export const READER_SIZE = 224;
export const DETECTOR_SIZE = 320;

export interface View {
  cx: number;
  cy: number;
  size: number;
  out: number;
  tilt: number;
}

export type Affine = readonly [number, number, number, number, number, number];

export function sourceMatrix({ cx, cy, size, out, tilt }: View): Affine {
  const angle = (tilt * Math.PI) / 180;
  const cos = (Math.cos(angle) * size) / out;
  const sin = (Math.sin(angle) * size) / out;
  const half = out / 2;
  return [cos, -sin, cx - half * (cos - sin), sin, cos, cy - half * (sin + cos)];
}

export function sourcePoint(view: View, x: number, y: number): [number, number] {
  const [a, b, c, d, e, f] = sourceMatrix(view);
  return [a * x + b * y + c, d * x + e * y + f];
}

export function readerViews(box: { cx: number; cy: number; size: number }): View[] {
  return TILTS.map((tilt) => ({ cx: box.cx, cy: box.cy, size: 1.5 * box.size, out: READER_SIZE, tilt }));
}
