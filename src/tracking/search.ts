import { FACE_ORDER, stickerSources, type Face, type Move } from "../cube/moves";
import type { Reading } from "./readings";

export interface FaceTurn {
  face: Face;
  quarters: 1 | 2 | 3;
  at: number;
}

export interface SearchSettings {
  beam: number;
  wrongFace: number;
  trust: number;
  turnCost: number;
  sameFaceCost: number;
  keepWithin: number;
}

export const SETTINGS: SearchSettings = {
  beam: 800,
  wrongFace: 0.4,
  trust: 0.4,
  turnCost: 6,
  sameFaceCost: 2,
  keepWithin: 40,
};

export interface SearchStep {
  at: number;
  states: Map<string, { score: number; index: number }>;
}

export interface SearchRun {
  steps: SearchStep[];
  push: (reading: Reading) => void;
  pass: (at: number) => void;
  best: () => FaceTurn[];
  turnsTo: (step: number, index: number) => FaceTurn[];
  seedOf: (step: number, index: number) => number;
}

const SUFFIXES = ["", "2", "'"] as const;
const TURNS = FACE_ORDER.flatMap((face, f) =>
  SUFFIXES.map((suffix, q) => ({
    face,
    f,
    quarters: (q + 1) as 1 | 2 | 3,
    sources: stickerSources(`${face}${suffix}` as Move),
  })),
).map((turn) => ({
  ...turn,
  moved: Int32Array.from({ length: 54 }, (_, i) => i).filter((i) => turn.sources[i] !== i),
}));
const CELLS = Int32Array.from([0, 1, 2, 3, 5, 6, 7, 8]);
const PRESENT = 0.3;
const STILL = 0.1;
const MOVED = 0.05;
const QUICK_FRAME = 1000 / 60;
const MOST_BETWEEN = 5;
const PACE_OVER = 9;
const LESS_PER_DOUBLING = 2;
const LOWEST_PRICE = 3;

function zobrist(seed: number): Uint32Array {
  const out = new Uint32Array(54 * 6);
  let a = seed;
  for (let i = 0; i < out.length; i++) {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out[i] = (t ^ (t >>> 14)) >>> 0;
  }
  return out;
}

const HASH_HI = zobrist(1);
const HASH_LO = zobrist(2);

function logAddExp(x: number, y: number): number {
  const gap = x - y;
  if (gap > 12) return x;
  if (gap < -12) return y;
  return Math.max(x, y) + Math.log1p(Math.exp(-Math.abs(gap)));
}

function difference(reading: Reading, reference: Reading): number {
  let changed = 0;
  let weight = 0;
  for (let f = 0; f < 6; f++) {
    const present = Math.min(reading.present[f]!, reference.present[f]!);
    if (present <= PRESENT) continue;
    for (let i = f * 63; i < f * 63 + 63; i++)
      changed += present * Math.abs(reading.stickers[i]! - reference.stickers[i]!);
    weight += present * 9;
  }
  return weight === 0 ? 1 : changed / 2 / weight;
}

interface FrameScore {
  count: number;
  faces: Int32Array;
  presents: Float64Array;
  bases: Float64Array;
  table: Float64Array;
  weight: number;
  right: number;
  wrong: number;
}

function frameScore(reading: Reading, settings: SearchSettings, weight: number): FrameScore {
  const frame: FrameScore = {
    count: 0,
    faces: new Int32Array(6),
    presents: new Float64Array(6),
    bases: new Float64Array(6),
    table: new Float64Array(54 * 6),
    weight: settings.trust * weight,
    right: Math.log(1 - settings.wrongFace),
    wrong: Math.log(settings.wrongFace),
  };
  for (let f = 0; f < 6; f++) {
    const present = reading.present[f]!;
    if (present <= PRESENT) continue;
    let visible = 0;
    for (let n = 0; n < 8; n++) {
      const cell = f * 9 + CELLS[n]!;
      const seen = 1 - reading.stickers[cell * 7 + 6]!;
      let sum = 0;
      for (let k = 0; k < 6; k++) sum += reading.stickers[cell * 7 + k]!;
      for (let k = 0; k < 6; k++) {
        const chance = 0.97 * (reading.stickers[cell * 7 + k]! / Math.max(sum, 1e-9)) + 0.03 / 6;
        frame.table[cell * 6 + k] = seen * Math.log(chance);
      }
      visible += seen;
    }
    frame.faces[frame.count] = f;
    frame.presents[frame.count] = present;
    frame.bases[frame.count] = Math.log(1 / 6) * visible;
    frame.count++;
  }
  return frame;
}

const SAME = Uint8Array.from({ length: 54 }, (_, i) => i);

function scoreState(states: Uint8Array, offset: number, sources: Uint8Array, frame: FrameScore): number {
  const table = frame.table;
  let total = 0;
  for (let n = 0; n < frame.count; n++) {
    const first = frame.faces[n]! * 9;
    let fit = 0;
    for (let c = 0; c < 8; c++) {
      const cell = first + CELLS[c]!;
      fit += table[cell * 6 + states[offset + sources[cell]!]!]!;
    }
    const base = frame.bases[n]!;
    total += frame.presents[n]! * (logAddExp(frame.right + fit, frame.wrong + base) - base);
  }
  return total * frame.weight;
}

function colours(facelets: string): Uint8Array {
  return Uint8Array.from(facelets, (letter) => FACE_ORDER.indexOf(letter as Face));
}

function hashOf(state: Uint8Array): [number, number] {
  let hi = 0;
  let lo = 0;
  for (let i = 0; i < 54; i++) {
    hi ^= HASH_HI[i * 6 + state[i]!]!;
    lo ^= HASH_LO[i * 6 + state[i]!]!;
  }
  return [hi >>> 0, lo >>> 0];
}

export function stateKey(facelets: string): string {
  const [hi, lo] = hashOf(colours(facelets));
  return `${hi}:${lo}`;
}

function stillness(): (reading: Reading) => number {
  let reference: Reading | null = null;
  return (reading) => {
    const change = reference === null ? 1 : difference(reading, reference);
    const weight = Math.min(1, STILL + ((1 - STILL) * change) / MOVED);
    if (weight >= 1) reference = reading;
    return weight;
  };
}

export function turnPrice(settings: SearchSettings): (at: number) => number {
  const gaps: number[] = [];
  let before: number | null = null;
  return (at) => {
    if (before !== null) gaps.push(Math.abs(at - before));
    if (gaps.length > PACE_OVER) gaps.shift();
    before = at;
    const usual = [...gaps].sort((a, b) => a - b)[gaps.length >> 1] ?? QUICK_FRAME;
    if (usual <= QUICK_FRAME) return settings.turnCost;
    const price = settings.turnCost - LESS_PER_DOUBLING * Math.log2(usual / QUICK_FRAME);
    return Math.max(Math.min(LOWEST_PRICE, settings.turnCost), price);
  };
}

export function turnState(state: Uint8Array, turn: Pick<FaceTurn, "face" | "quarters">): Uint8Array {
  const { sources } = TURNS[FACE_ORDER.indexOf(turn.face) * 3 + turn.quarters - 1]!;
  const after = new Uint8Array(54);
  for (let i = 0; i < 54; i++) after[i] = state[sources[i]!]!;
  return after;
}

export function stateNumber(state: Uint8Array): number {
  const [hi, lo] = hashOf(state);
  return hi * 2 ** 21 + (lo >>> 11);
}

export function stateScorer(settings: SearchSettings = SETTINGS) {
  const still = stillness();
  return (reading: Reading) => {
    const weight = still(reading);
    const frame = frameScore(reading, settings, weight);
    return { weight, score: (state: Uint8Array) => scoreState(state, 0, SAME, frame) };
  };
}

export function frameFits(
  readings: readonly Reading[],
  start: string,
  turns: readonly FaceTurn[],
  settings: SearchSettings = SETTINGS,
): { at: number; score: number; weight: number }[] {
  const still = stillness();
  let state = colours(start);
  let next = 0;
  return readings.map((reading) => {
    while (next < turns.length && turns[next]!.at <= reading.at) {
      const turn = turns[next++]!;
      const sources = TURNS[FACE_ORDER.indexOf(turn.face) * 3 + turn.quarters - 1]!.sources;
      state = state.map((_, i) => state[sources[i]!]!);
    }
    const weight = still(reading);
    const score = scoreState(state, 0, SAME, frameScore(reading, settings, weight));
    return { at: reading.at, score, weight };
  });
}

export function between(from: number, to: number): number[] {
  const count = Math.min(MOST_BETWEEN, Math.round((to - from) / QUICK_FRAME));
  return Array.from({ length: Math.max(0, count - 1) }, (_, i) => from + ((to - from) * (i + 1)) / count);
}

export function search(readings: readonly Reading[], start: string, settings: SearchSettings = SETTINGS): SearchRun {
  const run = startSearch(start, settings);
  for (const reading of readings) run.push(reading);
  return run;
}

export function topOf(close: number[], scores: Float64Array, beam: number): number[] {
  if (close.length > beam) {
    const cut = nthLargest(
      Float64Array.from(close, (k) => scores[k]!),
      beam - 1,
    );
    let ties = beam - close.filter((k) => scores[k]! > cut).length;
    close = close.filter((k) => scores[k]! > cut || (scores[k] === cut && ties-- > 0));
  }
  return close.sort((a, b) => scores[b]! - scores[a]!);
}

function nthLargest(values: Float64Array, n: number): number {
  let low = 0;
  let high = values.length - 1;
  while (low < high) {
    const pivot = values[(low + high) >> 1]!;
    let i = low;
    let j = high;
    while (i <= j) {
      while (values[i]! > pivot) i++;
      while (values[j]! < pivot) j--;
      if (i <= j) {
        const swap = values[i]!;
        values[i++] = values[j]!;
        values[j--] = swap;
      }
    }
    if (n <= j) high = j;
    else if (n >= i) low = i;
    else return values[n]!;
  }
  return values[n]!;
}

export interface Seed {
  state: string;
  score: number;
}

export function startSearch(start: string, settings: SearchSettings = SETTINGS): SearchRun {
  return searchFrom([{ state: start, score: 0 }], settings);
}

export function searchFrom(seeds: readonly Seed[], settings: SearchSettings): SearchRun {
  const beam = settings.beam;
  const room = beam * (TURNS.length + 1);
  let kept = new Uint8Array(beam * 54);
  let keptScore = new Float64Array(beam);
  let keptLast = new Int8Array(beam);
  let keptHi = new Uint32Array(beam);
  let keptLo = new Uint32Array(beam);
  let next = new Uint8Array(beam * 54);
  let nextScore = new Float64Array(beam);
  let nextLast = new Int8Array(beam);
  let nextHi = new Uint32Array(beam);
  let nextLo = new Uint32Array(beam);
  const childScore = new Float64Array(room);
  const childParent = new Int32Array(room);
  const childMove = new Int8Array(room);
  const childHi = new Uint32Array(room);
  const childLo = new Uint32Array(room);
  const tableSize = 2 ** Math.ceil(Math.log2(room * 1.5));
  const slots = new Int32Array(tableSize);
  const mask = tableSize - 1;

  seeds.forEach(({ state, score }, j) => {
    const seed = colours(state);
    kept.set(seed, j * 54);
    keptScore[j] = score;
    keptLast[j] = -1;
    [keptHi[j], keptLo[j]] = hashOf(seed);
  });
  let count = seeds.length;

  const steps: SearchStep[] = [];
  const parents: Int32Array[] = [];
  const moves: Int8Array[] = [];
  const still = stillness();

  const priceAt = turnPrice(settings);
  let price = settings.turnCost;

  const push = (reading: Reading) => {
    price = priceAt(reading.at);
    step(reading.at, frameScore(reading, settings, still(reading)));
  };
  const pass = (at: number) => step(at, null);
  const step = (at: number, frame: FrameScore | null) => {
    slots.fill(-1);
    let made = 0;
    for (let j = 0; j < count; j++) {
      for (let m = -1; m < (steps.length === 0 ? 0 : TURNS.length); m++) {
        const from = j * 54;
        let score = keptScore[j]!;
        let hi = keptHi[j]!;
        let lo = keptLo[j]!;
        const turn = m < 0 ? null : TURNS[m]!;
        if (turn) {
          const last = keptLast[j]!;
          score -= price + (last >= 0 && TURNS[last]!.f === turn.f ? settings.sameFaceCost : 0);
          for (let n = 0; n < turn.moved.length; n++) {
            const i = turn.moved[n]!;
            hi ^= HASH_HI[i * 6 + kept[from + i]!]! ^ HASH_HI[i * 6 + kept[from + turn.sources[i]!]!]!;
            lo ^= HASH_LO[i * 6 + kept[from + i]!]! ^ HASH_LO[i * 6 + kept[from + turn.sources[i]!]!]!;
          }
          hi >>>= 0;
          lo >>>= 0;
        }
        let slot = lo & mask;
        while (slots[slot]! >= 0) {
          const other = slots[slot]!;
          if (childHi[other] === hi && childLo[other] === lo) break;
          slot = (slot + 1) & mask;
        }
        const other = slots[slot]!;
        if (other >= 0) {
          if (score > childScore[other]!) {
            childScore[other] = score;
            childParent[other] = j;
            childMove[other] = m;
          }
          continue;
        }
        slots[slot] = made;
        childScore[made] = score;
        childParent[made] = j;
        childMove[made] = m;
        childHi[made] = hi;
        childLo[made] = lo;
        made++;
      }
    }

    if (frame !== null) {
      for (let k = 0; k < made; k++) {
        const m = childMove[k]!;
        childScore[k] =
          childScore[k]! + scoreState(kept, childParent[k]! * 54, m < 0 ? SAME : TURNS[m]!.sources, frame);
      }
    }
    let top = 0;
    for (let k = 1; k < made; k++) if (childScore[k]! > childScore[top]!) top = k;
    const floor = childScore[top]! - settings.keepWithin;
    const close: number[] = [top];
    for (let k = 0; k < made; k++) if (k !== top && childScore[k]! > floor) close.push(k);
    const chosen = topOf(close, childScore, beam);

    const stepParents = new Int32Array(chosen.length);
    const stepMoves = new Int8Array(chosen.length);
    const states: SearchStep["states"] = new Map();
    chosen.forEach((k, index) => {
      const from = childParent[k]! * 54;
      const sources = childMove[k]! < 0 ? SAME : TURNS[childMove[k]!]!.sources;
      for (let i = 0; i < 54; i++) next[index * 54 + i] = kept[from + sources[i]!]!;
      nextScore[index] = childScore[k]!;
      nextLast[index] = childMove[k]! >= 0 ? childMove[k]! : keptLast[childParent[k]!]!;
      nextHi[index] = childHi[k]!;
      nextLo[index] = childLo[k]!;
      stepParents[index] = childParent[k]!;
      stepMoves[index] = childMove[k]!;
      states.set(`${childHi[k]}:${childLo[k]}`, { score: childScore[k]!, index });
    });
    [kept, next] = [next, kept];
    [keptScore, nextScore] = [nextScore, keptScore];
    [keptLast, nextLast] = [nextLast, keptLast];
    [keptHi, nextHi] = [nextHi, keptHi];
    [keptLo, nextLo] = [nextLo, keptLo];
    count = chosen.length;
    steps.push({ at, states });
    parents.push(stepParents);
    moves.push(stepMoves);
  };

  const turnsTo = (step: number, index: number): FaceTurn[] => {
    const out: FaceTurn[] = [];
    let at = index;
    for (let i = step; i >= 0; i--) {
      const m = moves[i]![at]!;
      if (m >= 0) out.push({ face: TURNS[m]!.face, quarters: TURNS[m]!.quarters, at: steps[i]!.at });
      at = parents[i]![at]!;
    }
    return out.reverse();
  };

  const seedOf = (step: number, index: number) => {
    let at = index;
    for (let i = step; i >= 0; i--) at = parents[i]![at]!;
    return at;
  };

  return { steps, push, pass, seedOf, best: () => (steps.length === 0 ? [] : turnsTo(steps.length - 1, 0)), turnsTo };
}

const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };

export function tidyTurns(turns: readonly FaceTurn[]): FaceTurn[] {
  const groups: Map<Face, { quarters: number; at: number }>[] = [];
  for (const turn of turns) {
    const top = groups.at(-1);
    const group = top && [...top.keys()].some((f) => f === turn.face || f === OPPOSITE[turn.face]) ? top : new Map();
    if (group !== top) groups.push(group);
    const was = group.get(turn.face);
    const quarters = ((was?.quarters ?? 0) + turn.quarters) % 4;
    if (quarters === 0) group.delete(turn.face);
    else group.set(turn.face, { quarters, at: was?.at ?? turn.at });
    if (group.size === 0) groups.pop();
  }
  return groups.flatMap((group) =>
    FACE_ORDER.filter((face) => group.has(face)).map((face) => {
      const { quarters, at } = group.get(face)!;
      return { face, quarters: quarters as 1 | 2 | 3, at };
    }),
  );
}
