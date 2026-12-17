// A sticker-level 3x3 model built from geometry: every sticker has a position
// and an outward normal on a cube spanning -1..1, and a face turn rotates the
// stickers in that layer. It shares no tables with cubing.js, so the tests can
// use cubing.js as an independent check.

export type Face = "U" | "R" | "F" | "D" | "L" | "B";

type Vec = readonly [number, number, number];

const FACE_ORDER: readonly Face[] = ["U", "R", "F", "D", "L", "B"];

// Normal of each face, and the 3D position of the sticker at (row, col) when
// the face is read in the standard net orientation.
const FACES: Record<Face, { normal: Vec; at: (r: number, c: number) => Vec }> = {
  U: { normal: [0, 1, 0], at: (r, c) => [c - 1, 1, r - 1] },
  R: { normal: [1, 0, 0], at: (r, c) => [1, 1 - r, 1 - c] },
  F: { normal: [0, 0, 1], at: (r, c) => [c - 1, 1 - r, 1] },
  D: { normal: [0, -1, 0], at: (r, c) => [c - 1, -1, 1 - r] },
  L: { normal: [-1, 0, 0], at: (r, c) => [-1, 1 - r, c - 1] },
  B: { normal: [0, 0, -1], at: (r, c) => [1 - c, 1 - r, -1] },
};

interface Sticker {
  pos: Vec;
  normal: Vec;
  color: Face;
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

// Clockwise quarter turn seen from outside the face: -90 degrees about its normal.
function quarterClockwise(axis: Vec, v: Vec): Vec {
  const k = cross(axis, v);
  const d = dot(axis, v);
  return [-k[0] + axis[0] * d, -k[1] + axis[1] * d, -k[2] + axis[2] * d];
}

const key = (pos: Vec, normal: Vec) => `${pos.join(",")}|${normal.join(",")}`;

function solvedStickers(): Sticker[] {
  const stickers: Sticker[] = [];
  for (const face of FACE_ORDER) {
    const { normal, at } = FACES[face];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) stickers.push({ pos: at(r, c), normal, color: face });
  }
  return stickers;
}

function turn(stickers: Sticker[], face: Face): Sticker[] {
  const axis = FACES[face].normal;
  return stickers.map((s) =>
    dot(s.pos, axis) === 1
      ? { pos: quarterClockwise(axis, s.pos), normal: quarterClockwise(axis, s.normal), color: s.color }
      : s,
  );
}

function toFacelets(stickers: Sticker[]): string {
  const byPlace = new Map(stickers.map((s) => [key(s.pos, s.normal), s.color]));
  let out = "";
  for (const face of FACE_ORDER) {
    const { normal, at } = FACES[face];
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) out += byPlace.get(key(at(r, c), normal));
  }
  return out;
}

export function scrambleToFacelets(scramble: string): string {
  let stickers = solvedStickers();
  for (const token of scramble.trim().split(/\s+/).filter(Boolean)) {
    const match = /^([URFDLB])(['2]?)$/.exec(token);
    if (!match) throw new Error(`"${token}" is not a 3x3 face turn`);
    const quarters = match[2] === "'" ? 3 : match[2] === "2" ? 2 : 1;
    for (let i = 0; i < quarters; i++) stickers = turn(stickers, match[1] as Face);
  }
  return toFacelets(stickers);
}
