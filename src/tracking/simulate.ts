import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, applyMoves, parseMoves, stickerSources, type Face, type Move } from "../cube/moves";
import { CAMERA, heldPose, turnsOfMove, type Camera } from "./naming";
import type { Reading } from "./readings";
import type { FaceTurn } from "./search";

export function turnsByCentre(scramble: string, moves: readonly Move[], firstAt = 1000, every = 250): FaceTurn[] {
  let held = scrambleToFacelets(scramble);
  let at = firstAt;
  const out: FaceTurn[] = [];
  for (const move of moves) {
    const made = turnsOfMove(held, move);
    out.push(...made.map((turn) => ({ ...turn, at })));
    if (made.length > 0) at += every;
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

const FIRST = 500;
const ROTATING = 150;

export function simulateMoves(
  made: string,
  options: { pauseMs: number; startHold?: readonly Move[]; camera?: Camera; fps?: number },
): [FaceTurn[], Reading[]] {
  const camera = options.camera ?? CAMERA;
  const solved = scrambleToFacelets("");
  const startHeld = applyMoves(solved, options.startHold ?? []);
  const turns: FaceTurn[] = [];
  const holds: { at: number; held: string; next: string }[] = [];
  let held = startHeld;
  parseMoves(made).forEach((move, j) => {
    const at = FIRST + j * options.pauseMs;
    turns.push(...turnsOfMove(held, move).map((turn) => ({ ...turn, at })));
    const next = applyMoves(held, [move]);
    holds.push({ at, held, next });
    held = next;
  });
  const end = FIRST + holds.length * options.pauseMs + 1000;
  const readings = simulateReadings({
    start: solved,
    turns,
    end,
    fps: options.fps ?? 30,
    wrong: 0,
    hidden: 0,
    seed: 1,
  });
  return [
    turns,
    readings.map((reading) => {
      const moving = holds.find((h) => Math.abs(reading.at - h.at) < ROTATING / 2);
      const done = holds.filter((h) => h.at + ROTATING / 2 <= reading.at).at(-1);
      const pose = moving
        ? heldPose(camera, moving.held, moving.next, (reading.at - moving.at + ROTATING / 2) / ROTATING)
        : heldPose(camera, done ? done.next : startHeld);
      return { ...reading, pose };
    }),
  ];
}
