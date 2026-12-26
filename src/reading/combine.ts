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

export function turnChance(turning: Float32Array, frame: number, looks = TILTS.length): number {
  const views = turning.subarray(frame * looks, (frame + 1) * looks);
  return views.reduce((sum, v) => sum + v, 0) / looks;
}

function uprightPose(poses: Float32Array, tilts: readonly number[]): Float32Array {
  const look = Math.max(tilts.indexOf(0), 0);
  const pose = poses.slice(look * POSE, (look + 1) * POSE);
  const angle = (tilts[look]! * Math.PI) / 180;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  return pose.map((v, i) => (i < 3 ? cos * v + sin * pose[i + 3]! : i < 6 ? cos * v - sin * pose[i - 3]! : v));
}

export function combine(outputs: ReaderOutputs, frame: number, tilts: readonly number[] = TILTS): Omit<Reading, "at"> {
  const looks = tilts.length;
  const views = (values: Float32Array, per: number) => values.subarray(frame * looks * per, (frame + 1) * looks * per);
  const present = presentChances(views(outputs.present, FACES));
  const stickers = stickerChances(views(outputs.stickers, STICKERS));
  const combined = new Float32Array(STICKERS);
  for (let face = 0; face < FACES; face++) {
    const weights = Array.from({ length: looks }, (_, v) => present[v * FACES + face]! + 1e-3);
    const total = weights.reduce((a, b) => a + b, 0);
    const span = STICKERS / FACES;
    for (let k = face * span; k < (face + 1) * span; k++) {
      combined[k] = weights.reduce((sum, w, v) => sum + w * stickers[v * STICKERS + k]!, 0) / total;
    }
  }
  return {
    present: Float32Array.from({ length: FACES }, (_, face) => {
      let sum = 0;
      for (let v = 0; v < looks; v++) sum += present[v * FACES + face]!;
      return sum / looks;
    }),
    stickers: combined,
    pose: uprightPose(views(outputs.orientation, POSE), tilts).map((v) => Math.min(1, Math.max(-1, v))),
  };
}
