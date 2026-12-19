import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, applyMoves, stickerSources, type Face, type Move } from "../cube/moves";
import type { Reading } from "./readings";
import type { FaceTurn } from "./search";

const CENTRE: Record<Face, number> = { U: 4, R: 13, F: 22, D: 31, L: 40, B: 49 };

const MADE_OF: Record<string, [Face, 1 | -1][]> = {
  r: [["L", 1]],
  l: [["R", 1]],
  u: [["D", 1]],
  d: [["U", 1]],
  f: [["B", 1]],
  b: [["F", 1]],
  M: [
    ["R", 1],
    ["L", -1],
  ],
  E: [
    ["U", 1],
    ["D", -1],
  ],
  S: [
    ["F", -1],
    ["B", 1],
  ],
  x: [],
  y: [],
  z: [],
};

export function turnsByCentre(scramble: string, moves: readonly Move[], firstAt = 1000, every = 250): FaceTurn[] {
  let held = scrambleToFacelets(scramble);
  let at = firstAt;
  const out: FaceTurn[] = [];
  for (const move of moves) {
    const layer = move[0]!;
    const quarters = move.endsWith("2") ? 2 : move.endsWith("'") ? 3 : 1;
    const parts: [Face, 1 | -1][] = MADE_OF[layer] ?? [[layer as Face, 1]];
    for (const [where, sign] of parts) {
      out.push({
        face: held[CENTRE[where]] as Face,
        quarters: (sign === 1 ? quarters : 4 - quarters) as 1 | 2 | 3,
        at,
      });
    }
    if (parts.length > 0) at += every;
    held = applyMoves(held, [move]);
  }
  return out;
}

function random(seed: number): () => number {
  let a = seed * 2654435761;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURE = 0.9;
const TURNING = 50;

function colours(facelets: string): Uint8Array {
  return Uint8Array.from(facelets, (letter) => FACE_ORDER.indexOf(letter as Face));
}

function turned(state: Uint8Array, turn: FaceTurn): Uint8Array {
  const sources = stickerSources(`${turn.face}${["", "", "2", "'"][turn.quarters]}` as Move);
  return state.map((_, i) => state[sources[i]!]!);
}

export function simulateReadings(options: {
  start: string;
  turns: FaceTurn[];
  end: number;
  fps: number;
  wrong: number;
  hidden: number;
  seed: number;
  gaps?: [number, number][];
  present?: number[];
  lookalikes?: { from: number; to: number; turn: FaceTurn }[];
}): Reading[] {
  const next = random(options.seed);
  const startChance = (share: number) => share / (10 * Math.max(1 - share, 0.01));
  const misread = new Int8Array(54);
  const left = new Int8Array(54);
  const states = [colours(options.start)];
  for (const turn of options.turns) states.push(turned(states.at(-1)!, turn));

  const readings: Reading[] = [];
  for (let frame = 0; frame * (1000 / options.fps) <= options.end; frame++) {
    const at = Math.round(frame * (1000 / options.fps) * 10) / 10;
    for (let i = 0; i < 54; i++) {
      if (left[i]! > 0) {
        left[i] = left[i]! - 1;
        continue;
      }
      const roll = next();
      if (roll < startChance(options.hidden)) misread[i] = 6;
      else if (roll < startChance(options.hidden) + startChance(options.wrong)) misread[i] = Math.floor(next() * 6);
      else {
        misread[i] = -1;
        continue;
      }
      left[i] = 5 + Math.floor(next() * 11);
    }
    if ((options.gaps ?? []).some(([from, to]) => at >= from && at < to)) continue;

    const done = options.turns.filter((turn) => turn.at <= at - TURNING).length;
    const moving = options.turns[done];
    const mix = moving && moving.at - TURNING < at ? (at - moving.at + TURNING) / (2 * TURNING) : 0;
    const lookalike = (options.lookalikes ?? []).find(({ from, to }) => at >= from && at < to);
    const before = lookalike ? turned(states[done]!, lookalike.turn) : states[done]!;
    const after = states[done + 1] ?? before;

    const stickers = new Float32Array(378);
    for (let i = 0; i < 54; i++) {
      const read = (colour: number, share: number) => {
        const shown = misread[i]! >= 0 ? misread[i]! : colour;
        for (let k = 0; k < 7; k++) {
          const chance = shown === 6 ? (k === 6 ? 1 : 0) : k === 6 ? 0 : k === shown ? SURE : (1 - SURE) / 5;
          stickers[i * 7 + k] = stickers[i * 7 + k]! + share * chance;
        }
      };
      read(before[i]!, 1 - mix);
      if (mix > 0) read(after[i]!, mix);
    }
    readings.push({
      at,
      present: options.present ? Float32Array.from(options.present) : new Float32Array(6).fill(1),
      stickers,
      pose: Float32Array.from([1, 0, 0, 0, 1, 0, 0, 0, 1]),
    });
  }
  return readings;
}
