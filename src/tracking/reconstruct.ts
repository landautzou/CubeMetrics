import { scrambleToFacelets } from "../cube/cube";
import { recentre, type Move } from "../cube/moves";
import { nameMoves, type Camera, type NamedMove } from "./naming";
import type { Reading } from "./readings";
import { SETTINGS, frameFits, search, stateKey, tidyTurns, type FaceTurn, type SearchSettings } from "./search";

export type Outcome = { kind: "full" } | { kind: "partial"; until: number } | { kind: "noFit" };

export interface TurnSearch {
  turns: FaceTurn[];
  outcome: Outcome;
  fit: number;
}

export const FIT_FLOOR = 2.94;
export const STRETCH_FLOOR = 0.5;
const STRETCH = 1000;
const WIDER = 2;
const EDGE = 300;

export function turnErrors(found: readonly FaceTurn[], truth: readonly FaceTurn[]): number {
  const a = tidyTurns(found).map((t) => `${t.face}${t.quarters}`);
  const b = tidyTurns(truth).map((t) => `${t.face}${t.quarters}`);
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  a.forEach((x, i) => {
    const next = [i + 1];
    b.forEach((y, j) => next.push(Math.min(row[j + 1]! + 1, next[j]! + 1, row[j]! + (x === y ? 0 : 1))));
    row = next;
  });
  return row[b.length]!;
}

function joined(readings: readonly Reading[], start: string, settings: SearchSettings): FaceTurn[] | null {
  const n = readings.length;
  const forward = search(readings, start, settings);
  const backward = search([...readings].reverse(), recentre(scrambleToFacelets("")), settings);
  let best: { score: number; join: () => FaceTurn[] } | null = null;
  const consider = (score: number, join: () => FaceTurn[]) => {
    if (best === null || score > best.score) best = { score, join };
  };

  const solved = forward.steps[n - 1]!.states.get(stateKey(recentre(scrambleToFacelets(""))));
  if (solved) consider(solved.score, () => forward.turnsTo(n - 1, solved.index));
  const begun = backward.steps[n - 1]!.states.get(stateKey(start));
  if (begun) consider(begun.score, () => undo(backward.turnsTo(n - 1, begun.index), readings));

  for (let i = 0; i < n - 1; i++) {
    const ahead = forward.steps[i]!.states;
    const behind = backward.steps[n - 2 - i]!.states;
    const [small, large] = ahead.size <= behind.size ? [ahead, behind] : [behind, ahead];
    for (const [key, one] of small) {
      const other = large.get(key);
      if (!other) continue;
      const [f, b] = small === ahead ? [one, other] : [other, one];
      consider(f.score + b.score, () => [
        ...forward.turnsTo(i, f.index),
        ...undo(backward.turnsTo(n - 2 - i, b.index), readings),
      ]);
    }
  }
  return best === null ? null : (best as { join: () => FaceTurn[] }).join();
}

function undo(turns: readonly FaceTurn[], readings: readonly Reading[]): FaceTurn[] {
  const index = new Map(readings.map((r, i) => [r.at, i]));
  return turns
    .map((turn) => {
      const i = index.get(turn.at)!;
      return {
        face: turn.face,
        quarters: (4 - turn.quarters) as 1 | 2 | 3,
        at: readings[Math.min(i + 1, readings.length - 1)]!.at,
      };
    })
    .reverse();
}

function firstPoorStretch(fits: { at: number; score: number; weight: number }[], floor: number): number | null {
  let end = 0;
  let score = 0;
  let weight = 0;
  for (let i = 0; i < fits.length; i++) {
    while (end < fits.length && fits[end]!.at < fits[i]!.at + STRETCH) {
      score += fits[end]!.score;
      weight += fits[end]!.weight;
      end++;
    }
    if (fits[end - 1]!.at - fits[i]!.at >= STRETCH / 2 && score / weight < floor) return i;
    score -= fits[i]!.score;
    weight -= fits[i]!.weight;
  }
  return null;
}

interface TurnOptions {
  expectSolved: boolean;
  settings?: SearchSettings;
  floor?: number;
  stretchFloor?: number;
}

export function findTurns(readings: readonly Reading[], scramble: string, options: TurnOptions): TurnSearch {
  const settings = options.settings ?? SETTINGS;
  const first = searchOnce(readings, scramble, options, settings);
  if (first.outcome.kind === "full" || !options.expectSolved) return first;
  const wider = searchOnce(readings, scramble, options, { ...settings, beam: settings.beam * WIDER });
  return wider.outcome.kind === "full" ? wider : first;
}

function searchOnce(
  readings: readonly Reading[],
  scramble: string,
  options: TurnOptions,
  settings: SearchSettings,
): TurnSearch {
  const floor = options.floor ?? FIT_FLOOR;
  if (readings.length === 0) return { turns: [], outcome: { kind: "noFit" }, fit: 0 };
  const start = recentre(scrambleToFacelets(scramble));
  const both = options.expectSolved ? joined(readings, start, settings) : null;
  const turns = both ?? search(readings, start, settings).best();
  const fits = frameFits(readings, start, turns, settings);
  const fit = fits.reduce((sum, f) => sum + f.score, 0) / fits.reduce((sum, f) => sum + f.weight, 0);
  if (fit < floor || tidyTurns(turns).some((t) => t.at <= readings[0]!.at + EDGE))
    return { turns: [], outcome: { kind: "noFit" }, fit };

  const poor = firstPoorStretch(fits, options.stretchFloor ?? STRETCH_FLOOR);
  const late = options.expectSolved ? tidyTurns(turns).find((t) => t.at >= readings.at(-1)!.at - EDGE) : undefined;
  if (poor === null && late === undefined && (both !== null || !options.expectSolved)) {
    return { turns, outcome: { kind: "full" }, fit };
  }
  const poorUntil = poor === null ? readings.at(-1)!.at : readings[Math.max(poor - 1, 0)]!.at;
  const lateUntil =
    late === undefined ? Infinity : (readings.filter((r) => r.at < late.at).at(-1)?.at ?? readings[0]!.at);
  const until = Math.min(poorUntil, lateUntil);
  return { turns: turns.filter((t) => t.at <= until), outcome: { kind: "partial", until }, fit };
}

export interface Reconstruction {
  moves: NamedMove[];
  turns: FaceTurn[];
  outcome: Outcome;
  fit: number;
}

export function reconstructSolve(
  readings: readonly Reading[],
  scramble: string,
  options: {
    expectSolved?: boolean;
    startHold?: readonly Move[];
    algorithms?: readonly string[];
    camera?: Camera;
  } = {},
): Reconstruction {
  const found = findTurns(readings, scramble, { expectSolved: options.expectSolved ?? true });
  const named = nameMoves(found.turns, readings, {
    ...(options.startHold ? { startHold: options.startHold } : {}),
    ...(options.algorithms ? { algorithms: options.algorithms } : {}),
    ...(options.camera ? { camera: options.camera } : {}),
  });
  const until = found.outcome.kind === "partial" ? found.outcome.until : Infinity;
  const moves = found.outcome.kind === "noFit" ? [] : named.filter((m) => m.at <= until);
  return { moves, turns: found.turns, outcome: found.outcome, fit: found.fit };
}
