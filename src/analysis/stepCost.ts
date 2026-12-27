import type { AnalysisRecord, CaseKey, MoveEvent } from "../storage/solveStore";
import { averageTps, turnRate } from "./speed";

export const LOOK_OK = 300;
export const PAUSE_MS = 500;
const LEAST_TURNS = 3;

export interface UndoneRun {
  moves: string[];
  net: string | null;
  extra: number;
}

export const CAUSES = ["recognition", "pauses", "turns"] as const;
export type Cause = (typeof CAUSES)[number];
export type Causes = Record<Cause, number>;

export type MovesFor = (key: CaseKey) => string | null;

export interface StepCost {
  index: number;
  look: number;
  turn: number;
  turns: number;
  perSecond: number | null;
  moves: string[];
  alg: string | null;
  extraTurns: number;
  longestPause: number;
  undone: UndoneRun[];
  causes: Causes;
  cost: number;
}

export interface Pause {
  at: number;
  ms: number;
  step: number;
  before: string;
  nth: number;
  of: number;
  startsStep: boolean;
}

export interface Pace {
  turns: number;
  rotations: number;
  perSecond: number;
}

type Timed = Pick<AnalysisRecord, "moves" | "steps" | "gaps">;

const isRotation = (move: string) => /^[xyz]/.test(move);

const quarters = (move: string) => (move.includes("2") ? 2 : move.endsWith("'") ? 3 : 1);

const oneTurn = (layer: string, left: number) =>
  left === 0 ? null : left === 1 ? layer : left === 2 ? `${layer}2` : `${layer}'`;

export function undoneTurns(moves: readonly string[]): { count: number; runs: UndoneRun[] } {
  const runs: UndoneRun[] = [];
  let i = 0;
  while (i < moves.length) {
    let j = i + 1;
    while (j < moves.length && moves[j]![0] === moves[i]![0]) j++;
    const run = moves.slice(i, j);
    i = j;
    if (run.length < 2 || isRotation(run[0]!)) continue;
    const left = run.reduce((sum, move) => sum + quarters(move), 0) % 4;
    const needed = left === 0 ? 0 : left === 2 ? Math.min(run.length, 2) : 1;
    if (run.length > needed) runs.push({ moves: run, net: oneTurn(run[0]![0]!, left), extra: run.length - needed });
  }
  return { count: runs.reduce((sum, run) => sum + run.extra, 0), runs };
}

function eventsByStep(record: Timed): MoveEvent[][] {
  const { moves, steps } = record;
  let next = 0;
  return steps.map((step, s) => {
    const taken: MoveEvent[] = [];
    while (next < moves.length && (s === steps.length - 1 || moves[next]!.at < step.end)) taken.push(moves[next++]!);
    if (next < moves.length && moves[next]!.at === step.end) taken.push(moves[next++]!);
    return taken;
  });
}

const turnsIn = (events: readonly MoveEvent[]) => events.filter(({ move }) => !isRotation(move));

export const firstTurns = (record: Timed): number[] =>
  eventsByStep(record).map((events, index) => turnsIn(events)[0]?.at ?? record.steps[index]!.first);

const turnCount = (moves: readonly string[]) => moves.filter((move) => !isRotation(move)).length;

const linesUp = (move: string) => /^[Uy]/.test(move);

function betweenLineUps(moves: readonly string[]) {
  const first = moves.findIndex((move) => !linesUp(move));
  if (first < 0) return { ends: [moves], core: [] };
  let last = moves.length;
  while (linesUp(moves[last - 1]!)) last--;
  return { ends: [moves.slice(0, first), moves.slice(last)], core: moves.slice(first, last) };
}

export function unnecessaryTurns(moves: readonly string[], needed: string | null): number {
  if (needed === null) return undoneTurns(moves).count;
  const { ends, core } = betweenLineUps(moves);
  const more = turnCount(core) - turnCount(betweenLineUps(needed.split(" ")).core);
  return Math.max(0, more) + ends.reduce((all, end) => all + undoneTurns(end).count, 0);
}

export function stepCosts(
  record: Timed,
  algorithms: ReadonlyMap<CaseKey, string> | null,
  movesFor: MovesFor = (key) => algorithms?.get(key) ?? null,
): StepCost[] {
  const byStep = eventsByStep(record);
  const firsts = firstTurns(record);
  const held = pauses(record).filter((pause) => !pause.startsStep);
  return record.steps.map((step, index) => {
    const moves = byStep[index]!.map((event) => event.move);
    const look = firsts[index]! - step.start;
    const turn = step.end - firsts[index]!;
    const made = turnsIn(byStep[index]!).map((event) => event.at);
    const turns = made.length;
    const perSecond = turns < LEAST_TURNS ? null : turnRate(made, record.gaps) || null;
    const alg = step.case === null ? null : (algorithms?.get(step.case) ?? null);
    const extraTurns = unnecessaryTurns(moves, step.case === null ? null : movesFor(step.case));
    const stops = held.filter((pause) => pause.step === index).map(({ ms }) => ms);
    const paused = stops.reduce((sum, ms) => sum + ms - LOOK_OK, 0);
    const causes: Causes = {
      recognition: Math.max(0, look - LOOK_OK),
      pauses: paused,
      turns: turns > 0 ? (Math.max(0, turn - paused) * extraTurns) / turns : 0,
    };
    return {
      index,
      look,
      turn,
      turns,
      perSecond,
      moves,
      alg,
      extraTurns,
      longestPause: Math.max(0, ...stops),
      undone: undoneTurns(moves).runs,
      causes,
      cost: CAUSES.reduce((sum, cause) => sum + causes[cause], 0),
    };
  });
}

export function costliest(costs: readonly StepCost[]): number | null {
  let best: StepCost | null = null;
  for (const cost of costs) {
    if (
      best === null ||
      cost.cost > best.cost ||
      (cost.cost === best.cost && cost.look + cost.turn > best.look + best.turn)
    )
      best = cost;
  }
  return best?.index ?? null;
}

function outside(from: number, to: number, gaps: AnalysisRecord["gaps"] = []): { from: number; to: number }[] {
  const left: { from: number; to: number }[] = [];
  let at = from;
  for (const gap of gaps) {
    if (gap.to <= at || gap.from >= to) continue;
    if (gap.from > at) left.push({ from: at, to: gap.from });
    at = gap.to;
  }
  if (to > at) left.push({ from: at, to });
  return left;
}

export function pauses(record: Timed): Pause[] {
  const found: Pause[] = [];
  let last = 0;
  eventsByStep(record).forEach((events, step) => {
    const names = events.map((event) => event.move);
    events.forEach(({ move, at }, k) => {
      const still = outside(last, at, record.gaps).filter((part) => part.to - part.from >= PAUSE_MS);
      last = at;
      if (still.length === 0) return;
      const startsStep = names.slice(0, k).every(isRotation);
      const nth = names.slice(0, k + 1).filter((name) => name === move).length;
      const of = names.filter((name) => name === move).length;
      for (const { from, to } of still)
        found.push({ at: from, ms: to - from, step, before: move, nth, of, startsStep });
    });
  });
  return found;
}

export function pace(record: Timed): Pace {
  const { moves } = record;
  const turns = turnCount(moves.map((event) => event.move));
  return { turns, rotations: moves.length - turns, perSecond: averageTps(record) };
}
