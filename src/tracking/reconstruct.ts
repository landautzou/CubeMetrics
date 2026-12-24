import { scrambleToFacelets } from "../cube/cube";
import { recentre } from "../cube/moves";
import type { Ending } from "./ending";
import { nameMoves, type NamedMove } from "./naming";
import type { Reading } from "./readings";
import {
  SETTINGS,
  frameFits,
  search,
  startSearch,
  stateKey,
  tidyTurns,
  type FaceTurn,
  type SearchRun,
  type SearchSettings,
} from "./search";

export type Outcome = { kind: "full" } | { kind: "partial"; until: number } | { kind: "noFit" };

export interface Gap {
  from: number;
  to: number;
}

export interface TurnSearch {
  turns: FaceTurn[];
  outcome: Outcome;
  fit: number;
  gaps?: Gap[];
  start?: string;
}

export const FIT_FLOOR = 2.94;
export const STRETCH_FLOOR = 0.5;
export const SOLVED_FLOOR = 8;
export const SEEN_AGAIN_FLOOR = 4.3;
const STRETCH = 1000;
const SEEN_AGAIN = 3000;
const LONGEST_GAP = 4000;
const WIDER = 2;
const EDGE = 300;
const TAIL = 10_000;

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

function joined(
  forward: SearchRun,
  readings: readonly Reading[],
  start: string,
  settings: SearchSettings,
): FaceTurn[] | null {
  const n = readings.length;
  const from = readings.findIndex((r) => r.at >= readings[n - 1]!.at - TAIL);
  const tail = readings.slice(from);
  const backward = search(tail.slice().reverse(), recentre(scrambleToFacelets("")), settings);
  let best: { score: number; join: () => FaceTurn[] } | null = null;
  const consider = (score: number, join: () => FaceTurn[]) => {
    if (best === null || score > best.score) best = { score, join };
  };

  const solved = forward.steps[n - 1]!.states.get(stateKey(recentre(scrambleToFacelets(""))));
  if (solved) consider(solved.score, () => forward.turnsTo(n - 1, solved.index));
  const begun = from === 0 ? backward.steps[n - 1]!.states.get(stateKey(start)) : undefined;
  if (begun) consider(begun.score, () => undo(backward.turnsTo(n - 1, begun.index), tail));

  for (let i = Math.max(from - 1, 0); i < n - 1; i++) {
    const ahead = forward.steps[i]!.states;
    const behind = backward.steps[n - 2 - i]!.states;
    const [small, large] = ahead.size <= behind.size ? [ahead, behind] : [behind, ahead];
    for (const [key, one] of small) {
      const other = large.get(key);
      if (!other) continue;
      const [f, b] = small === ahead ? [one, other] : [other, one];
      consider(f.score + b.score, () => [
        ...forward.turnsTo(i, f.index),
        ...undo(backward.turnsTo(n - 2 - i, b.index), tail),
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

interface Fit {
  at: number;
  score: number;
  weight: number;
}

interface Run {
  first: number;
  last: number;
}

function poorStretches(fits: readonly Fit[], floor: number): Run[] {
  const runs: Run[] = [];
  let end = 0;
  let score = 0;
  let weight = 0;
  for (let i = 0; i < fits.length; i++) {
    while (end < fits.length && fits[end]!.at < fits[i]!.at + STRETCH) {
      score += fits[end]!.score;
      weight += fits[end]!.weight;
      end++;
    }
    if (fits[end - 1]!.at - fits[i]!.at >= STRETCH / 2 && score / weight < floor) {
      const open = runs.at(-1);
      if (open && i <= open.last + 1) open.last = end - 1;
      else runs.push({ first: i, last: end - 1 });
    }
    score -= fits[i]!.score;
    weight -= fits[i]!.weight;
  }
  return runs;
}

function unseen(fits: readonly Fit[], stretchFloor: number): { gaps: Run[]; lost: Run | null } {
  const gaps: Run[] = [];
  let open: Run | null = null;
  const poor = poorStretches(fits, stretchFloor);
  poor.forEach((run, i) => {
    open = { first: open?.first ?? run.first, last: run.last };
    const after = fits.slice(run.last + 1, poor[i + 1]?.first ?? fits.length);
    const long = fits[open.last]!.at - fits[open.first]!.at > LONGEST_GAP;
    if (long || after.length === 0 || after.at(-1)!.at - after[0]!.at < SEEN_AGAIN) return;
    if (meanFit(after) < SEEN_AGAIN_FLOOR) return;
    gaps.push(open);
    open = null;
  });
  return { gaps, lost: open };
}

interface StreamOptions {
  anyStart?: boolean;
  settings?: SearchSettings;
  floor?: number;
  stretchFloor?: number;
}

interface TurnOptions extends StreamOptions {
  expectSolved: boolean;
}

export interface TurnStream {
  push: (reading: Reading) => void;
  sofar: () => FaceTurn[];
  finish: (how: { ending: Ending }) => TurnSearch;
}

export function findTurns(readings: readonly Reading[], scramble: string, options: TurnOptions): TurnSearch {
  const stream = streamTurns(scramble, options);
  for (const reading of readings) stream.push(reading);
  return stream.finish({ ending: options.expectSolved ? "solved" : "DNF" });
}

export function streamTurns(scramble: string, options: StreamOptions = {}): TurnStream {
  const settings = options.settings ?? SETTINGS;
  const start = recentre(scrambleToFacelets(scramble));
  const forward = startSearch(start, settings);
  const readings: Reading[] = [];
  return {
    push: (reading) => {
      readings.push(reading);
      forward.push(reading);
    },
    sofar: () => forward.best(),
    finish: ({ ending }) => {
      const asSeen = () => settle(forward, readings, start, { ...options, expectSolved: false }, settings);
      if (ending === "+2" || ending === "DNF") return asSeen();
      const solved = { ...options, expectSolved: true };
      const first = settle(forward, readings, start, solved, settings);
      const seen = ending === "unsure" ? asSeen() : null;
      const looksSolved = seen === null || endsSolved(readings, start, forward.best(), settings);
      if (first.outcome.kind === "full" && (looksSolved || seen?.outcome.kind !== "full")) return first;
      if (seen?.outcome.kind === "full") return seen;
      if (first.outcome.kind === "noFit" && options.anyStart) {
        const back = fromSolved(readings, start, solved, settings);
        if (back) return back;
      }
      if (seen !== null && !looksSolved) return seen;
      const widened = { ...settings, beam: settings.beam * WIDER };
      const wider = settle(search(readings, start, widened), readings, start, solved, widened);
      return wider.outcome.kind === "full" ? wider : (seen ?? first);
    },
  };
}

function endsSolved(
  readings: readonly Reading[],
  start: string,
  turns: readonly FaceTurn[],
  settings: SearchSettings,
): boolean {
  if (readings.length === 0) return false;
  const tracked = endFit(readings, start, turns, settings);
  return endFit(readings, recentre(scrambleToFacelets("")), [], settings) >= tracked;
}

const SUFFIX = { 1: "", 2: "2", 3: "'" } as const;

function fromSolved(
  readings: readonly Reading[],
  scrambled: string,
  options: TurnOptions,
  settings: SearchSettings,
): TurnSearch | null {
  const solved = recentre(scrambleToFacelets(""));
  if (readings.length === 0 || endFit(readings, solved, [], settings) < SOLVED_FLOOR) return null;
  const setup = search(readings.slice().reverse(), solved, settings).best();
  const start = tidyTurns(setup)
    .map((turn) => `${turn.face}${SUFFIX[turn.quarters]}`)
    .join(" ");
  const from = recentre(scrambleToFacelets(start));
  const turns = undo(setup, readings);
  const { fit, gaps, lost, late } = judge(turns, readings, from, options, settings);
  if (fit < (options.floor ?? FIT_FLOOR) || gaps.length > 0 || lost !== null || late !== undefined) return null;
  return { turns, outcome: { kind: "full" }, fit, ...(from === scrambled ? {} : { start }) };
}

function endFit(
  readings: readonly Reading[],
  start: string,
  turns: readonly FaceTurn[],
  settings: SearchSettings,
): number {
  const from = readings.at(-1)!.at - EDGE;
  return meanFit(frameFits(readings, start, turns, settings).filter((f) => f.at >= from));
}

const meanFit = (fits: readonly { score: number; weight: number }[]) =>
  fits.reduce((sum, f) => sum + f.score, 0) / fits.reduce((sum, f) => sum + f.weight, 0);

function judge(
  turns: readonly FaceTurn[],
  readings: readonly Reading[],
  start: string,
  options: TurnOptions,
  settings: SearchSettings,
) {
  const fits = frameFits(readings, start, turns, settings);
  const fit = meanFit(fits);
  const { gaps, lost } = unseen(fits, options.stretchFloor ?? STRETCH_FLOOR);
  const late = options.expectSolved ? tidyTurns(turns).find((t) => t.at >= readings.at(-1)!.at - EDGE) : undefined;
  return { fit, gaps, lost, late };
}

function settle(
  forward: SearchRun,
  readings: readonly Reading[],
  start: string,
  options: TurnOptions,
  settings: SearchSettings,
): TurnSearch {
  const floor = options.floor ?? FIT_FLOOR;
  if (readings.length === 0) return { turns: [], outcome: { kind: "noFit" }, fit: 0 };
  const both = options.expectSolved ? joined(forward, readings, start, settings) : null;
  const turns = both ?? forward.best();
  const { fit, gaps, lost, late } = judge(turns, readings, start, options, settings);
  if (fit < floor || tidyTurns(turns).some((t) => t.at <= readings[0]!.at + EDGE))
    return { turns: [], outcome: { kind: "noFit" }, fit };

  const seen = gaps.map((gap) => ({ from: readings[gap.first]!.at, to: readings[gap.last]!.at }));
  const named = seen.length === 0 ? {} : { gaps: seen };
  if (lost === null && late === undefined && (both !== null || !options.expectSolved)) {
    return { turns, outcome: { kind: "full" }, fit, ...named };
  }
  const poorUntil = lost === null ? readings.at(-1)!.at : readings[Math.max(lost.first - 1, 0)]!.at;
  const lateUntil =
    late === undefined ? Infinity : (readings.filter((r) => r.at < late.at).at(-1)?.at ?? readings[0]!.at);
  const until = Math.min(poorUntil, lateUntil);
  return { turns: turns.filter((t) => t.at <= until), outcome: { kind: "partial", until }, fit, ...named };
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
  options: { expectSolved?: boolean } & NonNullable<Parameters<typeof nameMoves>[2]> = {},
): Reconstruction {
  const { expectSolved, ...naming } = options;
  const found = findTurns(readings, scramble, { expectSolved: expectSolved ?? true });
  const named = nameMoves(found.turns, readings, naming);
  const until = found.outcome.kind === "partial" ? found.outcome.until : Infinity;
  const moves = found.outcome.kind === "noFit" ? [] : named.filter((m) => m.at <= until);
  return { moves, turns: found.turns, outcome: found.outcome, fit: found.fit };
}
