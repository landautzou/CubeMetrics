import type { Reading } from "../tracking/readings";
import { TILTS } from "./crop";

export interface ReaderOutputs {
  present: Float32Array;
  stickers: Float32Array;
  orientation: Float32Array;
}

const FACES = 6;
const COLOURS = 7;
const STICKERS = 54 * COLOURS;
const POSE = 9;
const VIEWS = TILTS.length;
const UPRIGHT = TILTS.indexOf(0);

const isChance = (values: Float32Array, top: number) => values.every((v) => v >= 0 && v <= top);

function presentChances(raw: Float32Array): Float32Array {
  return isChance(raw, 1) ? raw : raw.map((v) => 1 / (1 + Math.exp(-v)));
}

function stickerChances(raw: Float32Array): Float32Array {
  if (isChance(raw, 1.001)) return raw;
  const out = new Float32Array(raw.length);
  for (let at = 0; at < raw.length; at += COLOURS) {
    const group = raw.subarray(at, at + COLOURS);
    const top = Math.max(...group);
    let sum = 0;
    group.forEach((v, c) => (sum += out[at + c] = Math.exp(v - top)));
    for (let c = 0; c < COLOURS; c++) out[at + c]! /= sum;
  }
  return out;
}

export function turnChance(turning: Float32Array, frame: number): number {
  const views = turning.subarray(frame * VIEWS, (frame + 1) * VIEWS);
  return views.reduce((sum, v) => sum + v, 0) / VIEWS;
}

export function combine(outputs: ReaderOutputs, frame: number): Omit<Reading, "at"> {
  const views = (values: Float32Array, per: number) => values.subarray(frame * VIEWS * per, (frame + 1) * VIEWS * per);
  const present = presentChances(views(outputs.present, FACES));
  const stickers = stickerChances(views(outputs.stickers, STICKERS));
  const combined = new Float32Array(STICKERS);
  for (let face = 0; face < FACES; face++) {
    const weights = Array.from({ length: VIEWS }, (_, v) => present[v * FACES + face]! + 1e-3);
    const total = weights.reduce((a, b) => a + b, 0);
    const span = STICKERS / FACES;
    for (let k = face * span; k < (face + 1) * span; k++) {
      combined[k] = weights.reduce((sum, w, v) => sum + w * stickers[v * STICKERS + k]!, 0) / total;
    }
  }
  return {
    present: Float32Array.from({ length: FACES }, (_, face) => {
      let sum = 0;
      for (let v = 0; v < VIEWS; v++) sum += present[v * FACES + face]!;
      return sum / VIEWS;
    }),
    stickers: combined,
    pose: views(outputs.orientation, POSE)
      .slice(UPRIGHT * POSE, (UPRIGHT + 1) * POSE)
      .map((v) => Math.min(1, Math.max(-1, v))),
  };
}
