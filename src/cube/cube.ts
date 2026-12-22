import { FACE_ORDER, applyMoves, type Move } from "./moves";

export type { Face } from "./moves";

const SOLVED = FACE_ORDER.map((face) => face.repeat(9)).join("");

export function scrambleToFacelets(scramble: string): string {
  const moves = scramble
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      if (!/^[URFDLB]['2]?$/.test(token)) throw new Error(`"${token}" is not a 3x3 face turn`);
      return token as Move;
    });
  return applyMoves(SOLVED, moves);
}
