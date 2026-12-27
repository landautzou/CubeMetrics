import { FACE_ORDER, parseMoves, stickerSources, type Move } from "../cube/moves";
import type { Reading } from "./readings";

const TURNS = FACE_ORDER.flatMap((face) => [face, `${face}2`, `${face}'`] as Move[]);
const SOLVED = Uint8Array.from({ length: 54 }, (_, i) => Math.floor(i / 9));
const AS_IT_IS = Uint8Array.from({ length: 54 }, (_, i) => i);
const PRESENT = 0.3;
const LEAST_CHANCE = 0.005;
const LEAST_GAIN = 4;
const LEAST_SHARE = 0.75;
const LEAST_LEAD = 1;

const follow = (state: Uint8Array, sources: Uint8Array) => sources.map((from) => state[from]!);

function evidence(readings: readonly Reading[]): Float64Array {
  const table = new Float64Array(54 * 6);
  for (const { present, stickers } of readings) {
    for (let i = 0; i < 54; i++) {
      const face = present[Math.floor(i / 9)]!;
      if (face <= PRESENT || i % 9 === 4) continue;
      const hidden = stickers[i * 7 + 6]!;
      const seen = Math.max(1 - hidden, 1e-9);
      const weight = (face * (1 - hidden)) / readings.length;
      for (let k = 0; k < 6; k++)
        table[i * 6 + k]! += weight * Math.log(6 * ((0.97 * stickers[i * 7 + k]!) / seen + LEAST_CHANCE));
    }
  }
  return table;
}

function* oneSlip(scramble: readonly Move[]): Generator<{ state: Uint8Array; made: () => Move[] }> {
  const before = [SOLVED];
  for (const move of scramble) before.push(follow(before.at(-1)!, stickerSources(move)));
  const after = [AS_IT_IS];
  for (const move of [...scramble].reverse()) after.unshift(follow(stickerSources(move), after[0]!));
  const slip = (at: number, replaced: 0 | 1, turns: Move[]) => ({
    state: follow(
      turns.reduce((state, turn) => follow(state, stickerSources(turn)), before[at]!),
      after[at + replaced]!,
    ),
    made: () => [...scramble.slice(0, at), ...turns, ...scramble.slice(at + replaced)],
  });
  for (let at = 0; at < scramble.length; at++) {
    yield slip(at, 1, []);
    for (const turn of TURNS) yield slip(at, 1, [turn]);
  }
  for (let at = 0; at <= scramble.length; at++) for (const turn of TURNS) yield slip(at, 0, [turn]);
}

export function slippedScramble(scramble: string, readings: readonly Reading[]): string | null {
  const listed = parseMoves(scramble);
  const table = evidence(readings);
  const fit = (state: Uint8Array) => state.reduce((sum, colour, i) => sum + table[i * 6 + colour]!, 0);
  const listedState = listed.reduce((state, move) => follow(state, stickerSources(move)), SOLVED);
  const listedFit = fit(listedState);
  const seen = new Set([listedState.join("")]);
  const oneTurnPast = new Set(TURNS.map((turn) => follow(listedState, stickerSources(turn)).join("")));
  let best = { fit: -Infinity, made: (): Move[] => [], past: false };
  let next = -Infinity;
  for (const { state, made } of oneSlip(listed)) {
    const key = state.join("");
    if (seen.has(key)) continue;
    seen.add(key);
    const found = fit(state);
    if (found > best.fit) {
      next = best.fit;
      best = { fit: found, made, past: oneTurnPast.has(key) };
    } else next = Math.max(next, found);
  }
  let possible = 0;
  for (let i = 0; i < 54; i++) possible += Math.max(...table.subarray(i * 6, i * 6 + 6));
  const clear =
    best.fit - listedFit >= LEAST_GAIN && best.fit >= LEAST_SHARE * possible && best.fit - next >= LEAST_LEAD;
  return clear && !best.past ? best.made().join(" ") : null;
}
