import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, recentre, type Move } from "../cube/moves";
import { oneTurnEnd, type Ending } from "./ending";
import { nameMoves, type NamedMove } from "./naming";
import type { Reading } from "./readings";
import {
  SETTINGS,
  between,
  frameFits,
  search,
  searchFrom,
  startSearch,
  stateKey,
  tidyTurns,
  type FaceTurn,
  type SearchRun,
  type SearchSettings,
  type SearchStep,
} from "./search";
import { slippedScramble } from "./slips";
import { cfopSteps } from "./steps";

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
  seenFrom?: number;
  oneTurnLeft?: true;
}

export const FIT_FLOOR = 2.94;
export const STRETCH_FLOOR = 0.5;
export const SOLVED_FLOOR = 8;
const DIM_SOLVED_FLOOR = 5;
const OTHER_START_FLOOR = 5;
export const SEEN_AGAIN_FLOOR = 4.3;
const STRETCH = 1000;
const SEEN_AGAIN = 3000;
const LONGEST_GAP = 4000;
const LOST_FLOOR = 3.7;
const LOST = 2000;
const EDGE = 300;
const STILL_AT_FIRST = 500;
const WIDE = { beam: 8000, keepWithin: 30 };
const WIDE_SEEDS = 800;
const WIDE_NEAR = 30;
const WIDE_MARGIN = 300;
const WIDE_LONGEST = 3500;
const NEAR_TAIL = 3000;
const TAIL = 10_000;
const SOLVED = recentre(scrambleToFacelets(""));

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

interface Backward {
  end: string;
  run: SearchRun;
  from: () => number;
  reach: (from: number) => void;
}

function searchBackward(readings: readonly Reading[], settings: SearchSettings, end = SOLVED): Backward {
  const run = startSearch(end, settings);
  let from = readings.length;
  return {
    end,
    run,
    from: () => from,
    reach: (to) => {
      while (from > to) run.push(readings[--from]!);
    },
  };
}

function joined(
  forward: SearchRun,
  readings: readonly Reading[],
  start: string,
  { end, run: backward, from: reached }: Backward,
  settings: SearchSettings,
): FaceTurn[] | null {
  const n = readings.length;
  const from = reached();
  let best: { score: number; join: () => FaceTurn[] } | null = null;
  const consider = (score: number, join: () => FaceTurn[]) => {
    if (best === null || score > best.score) best = { score, join };
  };

  const ended = forward.steps[n - 1]!.states.get(stateKey(end));
  if (ended) consider(ended.score, () => forward.turnsTo(n - 1, ended.index));
  const begun = from === 0 ? backward.steps[n - 1]!.states.get(stateKey(start)) : undefined;
  if (begun) consider(begun.score, () => undo(backward.turnsTo(n - 1, begun.index), readings));

  const scrambled = stateKey(start);
  let still = 0;
  frameFits(readings.slice(0, n - 1), start, [], settings).forEach(({ score }, i) => {
    still += score;
    const met = i >= from - 1 ? backward.steps[n - 2 - i]!.states.get(scrambled) : undefined;
    if (met) consider(still + met.score, () => undo(backward.turnsTo(n - 2 - i, met.index), readings));
  });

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
        ...undo(backward.turnsTo(n - 2 - i, b.index), readings),
      ]);
    }
  }
  return best === null ? null : (best as { join: () => FaceTurn[] }).join();
}

const topScore = ({ states }: SearchStep) => {
  let top = -Infinity;
  for (const { score } of states.values()) top = Math.max(top, score);
  return top;
};

function lostStretch(forward: SearchRun, { run, from }: Backward, readings: readonly Reading[]): Run {
  const n = readings.length;
  if (n < 2) return { first: 0, last: 0 };
  const start = Math.max(from() - 1, 0);
  const both = forward.steps
    .slice(start, n - 1)
    .map((ahead, i) => topScore(ahead) + topScore(run.steps[n - 2 - start - i]!));
  const top = both.reduce((most, score) => Math.max(most, score), -Infinity);
  const near = both.map((score) => score >= top - WIDE_NEAR);
  const [first, last] = [near.indexOf(true), near.lastIndexOf(true)].map((i) => start + i) as [number, number];
  return { first, last };
}

function joinedWide(
  forward: SearchRun,
  readings: readonly Reading[],
  start: string,
  back: Backward,
  settings: SearchSettings,
): FaceTurn[] | null {
  const n = readings.length;
  const lost = lostStretch(forward, back, readings);
  if (readings[lost.last]!.at - readings[lost.first]!.at > WIDE_LONGEST) return null;
  const from = readings.findIndex((r) => r.at >= readings[lost.first]!.at - WIDE_MARGIN);
  const until = readings[lost.last]!.at + WIDE_MARGIN;
  const seeds = [...forward.steps[from]!.states.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, WIDE_SEEDS)
    .map(({ score, index }) => ({ score, turns: forward.turnsTo(from, index) }));
  const wide = searchFrom(
    seeds.map(({ score, turns }) => ({
      score,
      state: turned(start, turns),
    })),
    { ...settings, ...WIDE },
  );
  let best: { score: number; join: () => FaceTurn[] } | null = null;
  for (let i = from + 1; i < n - 1 && readings[i]!.at <= until; i++) {
    for (const at of between(readings[i - 1]!.at, readings[i]!.at)) wide.pass(at);
    wide.push(readings[i]!);
    const step = wide.steps.length - 1;
    const ahead = wide.steps[step]!.states;
    for (const [key, behind] of back.run.steps[n - 2 - i]?.states ?? []) {
      const met = ahead.get(key);
      if (!met || met.score + behind.score <= (best?.score ?? -Infinity)) continue;
      best = {
        score: met.score + behind.score,
        join: () => [
          ...seeds[wide.seedOf(step, met.index)]!.turns,
          ...wide.turnsTo(step, met.index),
          ...undo(back.run.turnsTo(n - 2 - i, behind.index), readings),
        ],
      };
    }
  }
  return best === null ? null : best.join();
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
  scramble: () => string;
  finish: (how: { ending: Ending }) => TurnSearch;
}

export function findTurns(readings: readonly Reading[], scramble: string, options: TurnOptions): TurnSearch {
  const stream = streamTurns(scramble, options);
  for (const reading of readings) stream.push(reading);
  return stream.finish({ ending: options.expectSolved ? "solved" : "DNF" });
}

export function streamTurns(scramble: string, options: StreamOptions = {}): TurnStream {
  const settings = options.settings ?? SETTINGS;
  const readings: Reading[] = [];
  let made = scramble;
  let start = recentre(scrambleToFacelets(made));
  let forward = startSearch(start, settings);
  let checked = !options.anyStart;

  const checkScramble = () => {
    checked = true;
    const slipped = slippedScramble(scramble, readings);
    if (slipped === null) return;
    made = slipped;
    start = recentre(scrambleToFacelets(made));
    forward = search(readings, start, settings);
  };

  const finished = (ending: Ending): TurnSearch => {
    const asSeen = () => settle(forward, readings, start, { ...options, expectSolved: false }, settings);
    if (ending === "DNF") return asSeen();
    const all = ending === "solved" ? null : asSeen();
    if (ending === "+2" && all?.outcome.kind === "full") return all;
    const left = all && leftOneTurn(forward, readings, start, { ...options, expectSolved: true }, settings);
    if (left && (all.outcome.kind !== "full" || left.fit > all.fit)) return left;
    if (ending === "+2") return all!;
    const seen = all && untilLost(all, readings, start, settings);
    const looksSolved = seen === null || endsSolved(readings, start, forward.best(), settings);
    if (all?.outcome.kind === "full" && !looksSolved) return seen!;
    const solved = { ...options, expectSolved: true };
    const back = searchBackward(readings, settings);
    const joinedWithin = (span: number) => {
      const from = readings.findIndex((r) => r.at >= readings.at(-1)!.at - span);
      back.reach(Math.max(0, from));
      return settle(forward, readings, start, solved, settings, back);
    };
    const near = joinedWithin(NEAR_TAIL);
    if (near.outcome.kind === "full") return near;
    const first = joinedWithin(TAIL);
    if (first.outcome.kind === "full") return first;
    if (all?.outcome.kind === "full") return seen!;
    const solvedFit = readings.length === 0 ? -Infinity : endFit(readings, SOLVED, [], settings);
    if (solvedFit < DIM_SOLVED_FLOOR) return seen ?? first;
    back.reach(0);
    const anyStart = options.anyStart && solvedFit >= SOLVED_FLOOR;
    const other = anyStart ? fromSolved(readings, start, solved, settings, back) : null;
    const whole = settle(forward, readings, start, solved, settings, back);
    if (first.outcome.kind === "noFit") {
      if (whole.outcome.kind === "full") return whole;
      if (other) return other;
    }
    if (seen !== null && !looksSolved) return seen;
    if (whole.outcome.kind === "full") return whole;
    if (other && other.fit > whole.fit) return other;
    const wide = settle(forward, readings, start, solved, settings, back, joinedWide);
    if (wide.outcome.kind === "full") return wide;
    const later = anyStart && first.turns.length === 0 ? fromFirstStepSeen(readings, solved, settings, back) : null;
    return later ?? seen ?? upTo(first, readings[lostStretch(forward, back, readings).first]!.at);
  };

  return {
    push: (reading) => {
      if (!checked && readings.length > 0 && reading.at - readings[0]!.at >= STILL_AT_FIRST) checkScramble();
      readings.push(reading);
      forward.push(reading);
    },
    sofar: () => forward.best(),
    scramble: () => made,
    finish: ({ ending }) => {
      const found = finished(ending);
      return made === scramble || found.outcome.kind === "noFit" ? found : { start: made, ...found };
    },
  };
}

function leftOneTurn(
  forward: SearchRun,
  readings: readonly Reading[],
  start: string,
  options: TurnOptions,
  settings: SearchSettings,
): TurnSearch | null {
  if (readings.length === 0) return null;
  const last = readings.at(-1)!.at;
  const tracked = turned(start, forward.best());
  const end = oneTurnEnd(
    readings.filter((r) => r.at >= last - EDGE),
    tracked,
  );
  if (end === null) return null;
  const back = searchBackward(readings, settings, end);
  for (const span of [NEAR_TAIL, TAIL, Infinity]) {
    back.reach(readings.findIndex((r) => r.at >= last - span));
    const found = settle(forward, readings, start, options, settings, back);
    if (found.outcome.kind === "full") return { ...found, oneTurnLeft: true };
  }
  const wide = settle(forward, readings, start, options, settings, back, joinedWide);
  return wide.outcome.kind === "full" ? { ...wide, oneTurnLeft: true } : null;
}

function untilLost(
  found: TurnSearch,
  readings: readonly Reading[],
  start: string,
  settings: SearchSettings,
): TurnSearch {
  if (found.outcome.kind !== "full") return found;
  const last = readings.at(-1)!.at;
  const lost = { below: 0, at: Infinity };
  let below = 0;
  for (const { at, score, weight } of frameFits(readings, start, found.turns, settings).reverse()) {
    below += LOST_FLOOR * weight - score;
    if (last - at >= LOST && below > lost.below) Object.assign(lost, { below, at });
  }
  if (lost.at === Infinity) return found;
  return upTo(found, lost.at);
}

function upTo(found: TurnSearch, at: number): TurnSearch {
  if (tidyTurns(found.turns).length === 0) return found;
  if (found.outcome.kind === "partial" && found.outcome.until <= at) return found;
  const turns = found.turns.filter((turn) => turn.at <= at);
  if (tidyTurns(turns).length === 0) return { turns: [], outcome: { kind: "noFit" }, fit: found.fit };
  const gaps = found.gaps?.filter((gap) => gap.to <= at) ?? [];
  const named = gaps.length === 0 ? {} : { gaps };
  return { turns, outcome: { kind: "partial", until: at }, fit: found.fit, ...named };
}

function endsSolved(
  readings: readonly Reading[],
  start: string,
  turns: readonly FaceTurn[],
  settings: SearchSettings,
): boolean {
  if (readings.length === 0) return false;
  const tracked = endFit(readings, start, turns, settings);
  return endFit(readings, SOLVED, [], settings) >= tracked;
}

const SUFFIX = { 1: "", 2: "2", 3: "'" } as const;

const turned = (start: string, turns: readonly FaceTurn[]) =>
  recentre(
    applyMoves(
      start,
      turns.map((turn) => `${turn.face}${SUFFIX[turn.quarters]}` as Move),
    ),
  );

const written = (turns: readonly FaceTurn[]) =>
  tidyTurns(turns)
    .map((turn) => `${turn.face}${SUFFIX[turn.quarters]}`)
    .join(" ");

const stateOf = (setup: readonly FaceTurn[]) => recentre(scrambleToFacelets(written(setup)));

function fromSolved(
  readings: readonly Reading[],
  scrambled: string,
  options: TurnOptions,
  settings: SearchSettings,
  back: Backward,
): TurnSearch | null {
  const setup = back.run.best();
  const start = written(setup);
  const from = stateOf(setup);
  const turns = undo(setup, readings);
  const { fit, gaps, lost, late } = judge(turns, readings, from, options, settings);
  if (fit < (options.floor ?? FIT_FLOOR) || gaps.length > 0 || lost !== null || late !== undefined) return null;
  if (from === scrambled) return { turns, outcome: { kind: "full" }, fit };
  const before = readings.filter((r) => r.at < (turns[0]?.at ?? Infinity));
  const fitOf = (state: string) => meanFit(frameFits(before, state, [], settings));
  if (fit < OTHER_START_FLOOR || fitOf(from) < fitOf(scrambled)) return null;
  return { turns, outcome: { kind: "full" }, fit, start };
}

function seenAgainFrom(fits: readonly Fit[]): number | null {
  const last = fits.at(-1)!.at;
  const over = (from: number, span: number) => meanFit(fits.filter((f) => f.at >= from && f.at < from + span));
  let from: number | null = null;
  for (let i = fits.length - 1; i >= 0; i--) {
    const { at } = fits[i]!;
    if (last - at < SEEN_AGAIN) continue;
    if (over(at, SEEN_AGAIN) < SEEN_AGAIN_FLOOR) break;
    if (over(at, STRETCH) >= SEEN_AGAIN_FLOOR) from = at;
  }
  return from === null ? null : from + STRETCH;
}

function fromFirstStepSeen(
  readings: readonly Reading[],
  options: TurnOptions,
  settings: SearchSettings,
  back: Backward,
): TurnSearch | null {
  const setup = back.run.best();
  const all = undo(setup, readings);
  const seenAgain = seenAgainFrom(frameFits(readings, stateOf(setup), all, settings));
  if (seenAgain === null) return null;
  const after = all.filter((turn) => turn.at > seenAgain);
  const moves = after.map((turn) => ({ move: `${turn.face}${SUFFIX[turn.quarters]}` as Move, at: turn.at }));
  const steps = cfopSteps(written(setup.slice(0, after.length)), moves, { start: seenAgain })?.steps ?? [];
  const seenFrom = steps.find((step) => step.end > steps[0]!.end)?.end;
  if (seenFrom === undefined) return null;
  const turns = all.filter((turn) => turn.at > seenFrom);
  if (tidyTurns(turns).length === 0) return null;
  const kept = setup.slice(0, turns.length);
  const seen = readings.filter((r) => r.at >= seenFrom);
  const { fit, gaps, lost, late } = judge(turns, seen, stateOf(kept), options, settings);
  if (fit < (options.floor ?? FIT_FLOOR) || lost !== null || late !== undefined) return null;
  return {
    turns,
    outcome: { kind: "full" },
    fit,
    gaps: [
      { from: readings[0]!.at, to: seenFrom },
      ...gaps.map((gap) => ({ from: seen[gap.first]!.at, to: seen[gap.last]!.at })),
    ],
    start: written(kept),
    seenFrom,
  };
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
  back?: Backward,
  join = joined,
): TurnSearch {
  const floor = options.floor ?? FIT_FLOOR;
  if (readings.length === 0) return { turns: [], outcome: { kind: "noFit" }, fit: 0 };
  const both = back ? join(forward, readings, start, back, settings) : null;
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
