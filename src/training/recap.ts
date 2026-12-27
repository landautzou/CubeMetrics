import { LOOK_OK, pauses, stepCosts, undoneTurns, type StepCost } from "../analysis/stepCost";
import type { Penalty } from "../stats/stats";
import type { AnalysisRecord, CaseKey, StepRecord } from "../storage/solveStore";
import type { StepName } from "../tracking/steps";
import { CROSS, caseFor, type CaseSet } from "./cases";
import { trainedAs } from "./progress";
import { isRotation } from "./ways";

export const PERIODS = ["today", "25", "50"] as const;
export type Period = (typeof PERIODS)[number];

export const CAUSES = ["recognition", "pauses", "turns"] as const;
export type Cause = (typeof CAUSES)[number];
type Causes = Record<Cause, number>;

export const RECAP_STEPS = ["cross", "pair 1", "pair 2", "pair 3", "pair 4", "oll", "pll"] as const;
export type RecapStep = (typeof RECAP_STEPS)[number];

export interface TimedSolve {
  id: number;
  date: number;
  penalty: Penalty;
  time: number;
}

export interface StepLoss {
  step: RecapStep;
  lost: number;
  causes: Causes;
  mainly: Cause;
}

export interface Loss extends StepLoss {
  look: number;
  turns: number;
  extra: number;
  stopped: number;
  solves: number;
  worst: { solve: number; part: number; look: number; turns: number; pause: number };
}

export type TimeLoss = { lost: number; solve: number | null } & (
  | { kind: "slow"; solves: number[]; without: number }
  | { kind: "slowing"; run: Run }
  | { kind: "plusTwo"; count: number }
);

interface Run {
  size: number;
  first: number;
  last: number;
}

export type Good =
  | { kind: "single" | "fastest"; ms: number }
  | { kind: "average"; size: number; ms: number }
  | { kind: "step"; step: RecapStep; now: number; was: number }
  | { kind: "faster"; run: Run }
  | { kind: "clean"; count: number };

export interface Drill {
  set: CaseSet | "cross";
  keys: CaseKey[];
  mainly: Cause;
}

export interface Recap {
  count: number;
  average: number | null;
  usual: number | null;
  good: Good[];
  read: number;
  steps: (StepLoss | { step: RecapStep; lost: null })[];
  losses: Loss[];
  timeLosses: TimeLoss[];
  drill: Drill | null;
}

const GOOD_SHOWN = 3;
const LOSSES_SHOWN = 2;
const CASES_DRILLED = 3;
const USUAL_FROM = 100;
const USUAL_LEAST = 12;
const STEP_LEAST = 5;
const RUN_LEAST = 12;
const SPREAD_LEAST = 5;
const WORTH_SAYING = 50;
const FASTER_STEP = 100;
const REAL_CHANGE = 0.01;
const PLUS_TWO = 2000;
const AVERAGES = [100, 12, 5] as const;

const PART_OF: Partial<Record<StepName, RecapStep>> = { edges: "oll", corners: "pll" };
const SET_OF: Record<RecapStep, CaseSet | "cross"> = {
  cross: "cross",
  "pair 1": "F2L",
  "pair 2": "F2L",
  "pair 3": "F2L",
  "pair 4": "F2L",
  oll: "OLL",
  pll: "PLL",
};

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const mean = (values: readonly number[]) => sum(values) / values.length;
const largest = <T>(all: readonly T[], size: (one: T) => number): T =>
  all.reduce((best, one) => (size(one) > size(best) ? one : best));
const mainCause = (causes: Causes) => largest(CAUSES, (cause) => causes[cause]);

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export function inPeriod(solves: readonly TimedSolve[], period: Period, today: Date): number[] {
  const all = solves.map((_, i) => i);
  if (period !== "today") return all.slice(-Number(period));
  return all.filter((i) => sameDay(new Date(solves[i]!.date * 1000), today));
}

const linesUp = (move: string) => /^[Uy]/.test(move);
const turnCount = (moves: readonly string[]) => moves.filter((move) => !isRotation(move)).length;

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
  return Math.max(0, more) + sum(ends.map((end) => undoneTurns(end).count));
}

interface Part {
  part: number;
  key: CaseKey | null;
  time: number;
  look: number;
  turns: number;
  extra: number;
  pause: number;
  causes: Causes;
}

interface SeenStep extends Omit<Part, "part" | "key"> {
  step: RecapStep;
  parts: Part[];
}

type MovesFor = (key: CaseKey) => string | null;

const seenInFull = (step: StepRecord, gaps: AnalysisRecord["gaps"] = []) =>
  !gaps.some((gap) => gap.from < step.end && gap.to > step.start);

function partOf(step: StepRecord, cost: StepCost, held: readonly number[], movesFor: MovesFor): Part {
  const extra = unnecessaryTurns(cost.moves, step.case === null ? null : movesFor(step.case));
  const paused = sum(held.map((ms) => ms - LOOK_OK));
  return {
    part: cost.index,
    key: trainedAs(step) ?? (step.whole !== null && caseFor(step.whole) ? step.whole : null),
    time: step.end - step.start,
    look: cost.look,
    turns: cost.turns,
    extra,
    pause: Math.max(0, ...held),
    causes: {
      recognition: cost.lookCost,
      pauses: paused,
      turns: cost.turns === 0 ? 0 : (Math.max(0, cost.turn - paused) * extra) / cost.turns,
    },
  };
}

export function stepsSeen(record: AnalysisRecord, movesFor: MovesFor): SeenStep[] {
  const costs = stepCosts(record, null);
  const held = pauses(record).filter((pause) => !pause.startsStep);
  return RECAP_STEPS.flatMap((name) => {
    const mine = costs.filter(({ index }) => {
      const own = record.steps[index]!.name;
      return (PART_OF[own] ?? own) === name;
    });
    const finished = mine.some(({ index }) => record.steps[index]!.name === name);
    if (!finished || !mine.every(({ index }) => seenInFull(record.steps[index]!, record.gaps))) return [];
    const parts = mine.map((cost) =>
      partOf(
        record.steps[cost.index]!,
        cost,
        held.filter(({ step }) => step === cost.index).map(({ ms }) => ms),
        movesFor,
      ),
    );
    const total = (of: (part: Part) => number) => sum(parts.map(of));
    return [
      {
        step: name,
        parts,
        time: total(({ time }) => time),
        look: total(({ look }) => look),
        turns: total(({ turns }) => turns),
        extra: total(({ extra }) => extra),
        pause: Math.max(...parts.map(({ pause }) => pause)),
        causes: {
          recognition: total(({ causes }) => causes.recognition),
          pauses: total(({ causes }) => causes.pauses),
          turns: total(({ causes }) => causes.turns),
        },
      },
    ];
  });
}

interface ReadSolve {
  solve: number;
  steps: SeenStep[];
}

function lossesIn(read: readonly ReadSolve[]): Loss[] {
  return RECAP_STEPS.flatMap((step) => {
    const met = read.flatMap(({ solve, steps }) => {
      const seen = steps.find((one) => one.step === step);
      return seen ? [{ solve, seen }] : [];
    });
    if (met.length === 0) return [];
    const average = (of: (seen: SeenStep) => number) => mean(met.map(({ seen }) => of(seen)));
    const causes: Causes = {
      recognition: average((seen) => seen.causes.recognition),
      pauses: average((seen) => seen.causes.pauses),
      turns: average((seen) => seen.causes.turns),
    };
    const mainly = mainCause(causes);
    const { solve, seen } = largest(met, (one) => one.seen.causes[mainly]);
    return [
      {
        step,
        causes,
        mainly,
        lost: sum(CAUSES.map((cause) => causes[cause])),
        look: average(({ look }) => look),
        turns: average(({ turns }) => turns),
        extra: average(({ extra }) => extra),
        stopped: met.filter((one) => one.seen.pause > 0).length,
        solves: met.length,
        worst: {
          solve,
          part: largest(seen.parts, (part) => part.causes[mainly]).part,
          look: seen.look,
          turns: seen.turns,
          pause: seen.pause,
        },
      },
    ];
  });
}

function drillFor(losses: readonly Loss[], read: readonly ReadSolve[]): Drill | null {
  for (const { step, mainly } of losses) {
    const set = SET_OF[step];
    if (set === "cross") return { set, keys: [CROSS], mainly };
    const lost = new Map<CaseKey, number[]>();
    for (const seen of read.flatMap(({ steps }) => steps)) {
      if (SET_OF[seen.step] !== set) continue;
      for (const { key, causes } of seen.parts) {
        if (key !== null) lost.set(key, [...(lost.get(key) ?? []), causes[mainly]]);
      }
    }
    const keys = [...lost]
      .map(([key, times]) => ({ key, lost: mean(times) }))
      .filter((one) => one.lost >= WORTH_SAYING)
      .sort((a, b) => b.lost - a.lost)
      .slice(0, CASES_DRILLED)
      .map(({ key }) => key);
    if (keys.length > 0) return { set, keys, mainly };
  }
  return null;
}

function runOf(times: readonly number[]): Run | null {
  if (times.length < RUN_LEAST) return null;
  const size = Math.floor(times.length / 3);
  return { size, first: mean(times.slice(0, size)), last: mean(times.slice(-size)) };
}

function timeLossesIn(solves: readonly TimedSolve[], chosen: readonly number[], run: Run | null): TimeLoss[] {
  const finished = chosen.filter((i) => Number.isFinite(solves[i]!.time));
  if (finished.length === 0) return [];
  const timeOf = (i: number) => solves[i]!.time;
  const average = mean(finished.map(timeOf));
  const found: TimeLoss[] = [];
  const spread = Math.sqrt(mean(finished.map((i) => (timeOf(i) - average) ** 2)));
  const slow = finished.filter((i) => timeOf(i) > average + spread);
  if (finished.length >= SPREAD_LEAST && slow.length > 0) {
    const without = mean(finished.filter((i) => !slow.includes(i)).map(timeOf));
    found.push({ kind: "slow", solves: slow, without, lost: average - without, solve: largest(slow, timeOf) });
  }
  if (run && run.last > run.first * (1 + REAL_CHANGE))
    found.push({ kind: "slowing", run, lost: average - run.first, solve: null });
  const plusTwo = finished.filter((i) => solves[i]!.penalty === "+2");
  if (plusTwo.length > 0)
    found.push({
      kind: "plusTwo",
      count: plusTwo.length,
      lost: (PLUS_TWO * plusTwo.length) / finished.length,
      solve: plusTwo.at(-1)!,
    });
  return biggest(found);
}

const biggest = <T extends { lost: number }>(losses: readonly T[]): T[] =>
  losses
    .filter(({ lost }) => lost >= WORTH_SAYING)
    .sort((a, b) => b.lost - a.lost)
    .slice(0, LOSSES_SHOWN);

function fasterStep(now: readonly ReadSolve[], before: readonly ReadSolve[]): Good | null {
  const timesOf = (read: readonly ReadSolve[], step: RecapStep) =>
    read.flatMap(({ steps }) => steps.filter((one) => one.step === step).map(({ time }) => time));
  const gains = RECAP_STEPS.flatMap((step) => {
    const [mine, usual] = [timesOf(now, step), timesOf(before, step)];
    if (mine.length < STEP_LEAST || usual.length < STEP_LEAST) return [];
    return [{ kind: "step" as const, step, now: mean(mine), was: mean(usual) }];
  });
  if (gains.length === 0) return null;
  const best = largest(gains, (gain) => gain.was - gain.now);
  return best.was - best.now >= FASTER_STEP ? best : null;
}

export interface Bests {
  best: Readonly<Record<"single" | "ao5" | "ao12" | "ao100", number | null>>;
  bestAt: Readonly<Record<"single" | "ao5" | "ao12" | "ao100", number | null>>;
}

function recordsIn({ best, bestAt }: Bests, from: number): Good[] {
  const beaten = (measure: keyof Bests["best"], size: number) => {
    const [ms, at] = [best[measure], bestAt[measure]];
    return ms !== null && Number.isFinite(ms) && at !== null && from >= size && at + size > from ? ms : null;
  };
  const single = from >= USUAL_LEAST ? beaten("single", 1) : null;
  const averages = AVERAGES.flatMap((size) => {
    const ms = beaten(`ao${size}`, size);
    return ms === null ? [] : [{ kind: "average" as const, size, ms }];
  });
  return [...(single === null ? [] : [{ kind: "single" as const, ms: single }]), ...averages.slice(0, 1)];
}

export function recapOf(input: {
  solves: readonly TimedSolve[];
  period: Period;
  today: Date;
  bests: Bests;
  history: readonly AnalysisRecord[];
  movesFor: MovesFor;
}): Recap {
  const { solves, period, today, bests, history, movesFor } = input;
  const chosen = inPeriod(solves, period, today);
  const from = chosen[0] ?? solves.length;
  const before = solves.map((_, i) => i).slice(Math.max(0, from - USUAL_FROM), from);
  const finite = (places: readonly number[]) =>
    places.map((i) => solves[i]!.time).filter((time) => Number.isFinite(time));
  const [times, usualTimes] = [finite(chosen), finite(before)];

  const records = new Map(history.map((record) => [record.id, record]));
  const readIn = (places: readonly number[], moves: MovesFor): ReadSolve[] =>
    places.flatMap((solve) => {
      const record = records.get(solves[solve]!.id);
      const steps = record ? stepsSeen(record, moves) : [];
      return steps.length > 0 ? [{ solve, steps }] : [];
    });
  const read = readIn(chosen, movesFor);
  const all = lossesIn(read);
  const losses = biggest(all);

  const run = runOf(times);
  const good: (Good | null)[] = [
    ...(chosen.length > 0 ? recordsIn(bests, from) : []),
    fasterStep(
      read,
      readIn(before, () => null),
    ),
    run && run.last < run.first * (1 - REAL_CHANGE) ? { kind: "faster", run } : null,
    chosen.length >= RUN_LEAST && chosen.every((i) => solves[i]!.penalty === "OK")
      ? { kind: "clean", count: chosen.length }
      : null,
  ];
  const found = good.filter((one) => one !== null).slice(0, GOOD_SHOWN);

  return {
    count: chosen.length,
    average: times.length > 0 ? mean(times) : null,
    usual: usualTimes.length >= USUAL_LEAST ? mean(usualTimes) : null,
    good: found.length > 0 || times.length === 0 ? found : [{ kind: "fastest", ms: Math.min(...times) }],
    read: read.length,
    steps: RECAP_STEPS.map((step) => all.find((loss) => loss.step === step) ?? { step, lost: null }),
    losses,
    timeLosses: read.length > 0 ? [] : timeLossesIn(solves, chosen, run),
    drill: drillFor(losses, read),
  };
}
