import { PIECES } from "../cube/moves";
import type { TrainingCase } from "../training/cases";
import { STICKERS } from "./CubeNet";

const YELLOW_ON_TOP: Record<string, string> = {
  U: STICKERS.D,
  D: STICKERS.U,
  F: STICKERS.F,
  B: STICKERS.B,
  R: STICKERS.L,
  L: STICKERS.R,
};
const OTHER = "#7f8da4";
const CELL = 22;
const [TOP, RIGHT, FRONT, LEFT, BACK] = [0, 9, 18, 36, 45];

interface Sticker {
  d: string;
  place: number;
}

const box = (place: number, x: number, y: number, w: number, h: number): Sticker => ({
  place,
  d: `M${x} ${y}h${w}v${h}h${-w}Z`,
});

const THREE = [0, 1, 2];
const FROM_ABOVE: readonly Sticker[] = [
  ...THREE.flatMap((r) => THREE.map((c) => box(TOP + r * 3 + c, 17 + c * CELL, 17 + r * CELL, CELL, CELL))),
  ...THREE.flatMap((i) => [
    box(FRONT + i, 17 + i * CELL, 87, CELL, 9),
    box(RIGHT + i, 87, 61 - i * CELL, 9, CELL),
    box(BACK + i, 61 - i * CELL, 4, CELL, 9),
    box(LEFT + i, 4, 17 + i * CELL, 9, CELL),
  ]),
];

function tile(place: number, corners: readonly (readonly [number, number, number])[]): Sticker {
  const at = corners.map(
    ([x, y, z]) => `${(50 + (x - y) * 12.6).toFixed(1)} ${(6.8 + (x + y) * 7.2 + z * 14.4).toFixed(1)}`,
  );
  return { place, d: `M${at.join("L")}Z` };
}

const FROM_THE_CORNER: readonly Sticker[] = THREE.flatMap((r) =>
  THREE.flatMap((c) => [
    tile(TOP + r * 3 + c, [
      [c, r, 0],
      [c + 1, r, 0],
      [c + 1, r + 1, 0],
      [c, r + 1, 0],
    ]),
    tile(FRONT + r * 3 + c, [
      [c, 3, r],
      [c + 1, 3, r],
      [c + 1, 3, r + 1],
      [c, 3, r + 1],
    ]),
    tile(RIGHT + r * 3 + c, [
      [3, 3 - c, r],
      [3, 2 - c, r],
      [3, 2 - c, r + 1],
      [3, 3 - c, r + 1],
    ]),
  ]),
);

function coloursOf({ set, facelets }: TrainingCase): (place: number) => string {
  const lastLayer = new Set(PIECES.filter((piece) => piece.some((i) => facelets[i] === "U")).flat());
  const matters = (place: number) => set === "PLL" || (set === "OLL" ? facelets[place] === "U" : !lastLayer.has(place));
  return (place) => (matters(place) ? YELLOW_ON_TOP[facelets[place]!]! : OTHER);
}

export function CasePicture({ of }: { of: TrainingCase }) {
  const colour = coloursOf(of);
  return (
    <svg className="cm-case" viewBox="0 0 100 100" aria-hidden="true">
      {(of.set === "F2L" ? FROM_THE_CORNER : FROM_ABOVE).map(({ d, place }) => (
        <path key={place} d={d} fill={colour(place)} />
      ))}
    </svg>
  );
}
