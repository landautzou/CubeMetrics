export const PENALTIES = ["OK", "+2", "DNF"] as const;

export type Penalty = (typeof PENALTIES)[number];

export interface Solve {
  ms: number;
  penalty: Penalty;
  scramble: string;
  date: number;
  comment?: string;
  wrongScramble?: true;
  firstScramble?: string;
  session?: string;
}

type StatValue = number | null;

export interface Measures {
  single: StatValue;
  mo3: StatValue;
  ao5: StatValue;
  ao12: StatValue;
  ao100: StatValue;
}

export type Measure = keyof Measures;

export interface Row {
  time: number;
  ao5: StatValue;
  ao12: StatValue;
}

export interface Stats {
  count: number;
  mean: StatValue;
  current: Measures;
  best: Measures;
  bestAt: Record<Measure, number | null>;
  rows: Row[];
  solves: Solve[];
  options: StatsOptions;
}

export interface Round {
  measure: Measure;
  start: number;
  solves: Solve[];
  trimmed: ReadonlySet<number>;
  value: StatValue;
}

function effectiveTime(solve: Solve): number {
  if (solve.penalty === "DNF") return Infinity;
  return solve.penalty === "+2" ? solve.ms + 2000 : solve.ms;
}

interface StatsOptions {
  trimBetter: string;
  trimWorse: string;
  milli: boolean;
}

const WCA_STATS: StatsOptions = { trimBetter: "5%", trimWorse: "auto", milli: false };

function statTime(solve: Solve, milli: boolean): number {
  const t = effectiveTime(solve);
  const unit = milli ? 1 : 10;
  return Number.isFinite(t) ? Math.floor(t / unit) * unit : t;
}

function trimCount(size: number, trim: string): number {
  if (trim === "50%") return size >> 1;
  if (trim.endsWith("%")) return Math.ceil((size / 100) * Number(trim.slice(0, -1)));
  return Number(trim) || 0;
}

function trimCounts(size: number, options: StatsOptions): [number, number] {
  let better = trimCount(size, options.trimBetter);
  let worse = trimCount(size, options.trimWorse === "auto" ? options.trimBetter : options.trimWorse);
  if (better + worse === size) return [Math.max(better - 1, 0), Math.max(worse - 1, 0)];
  while (better + worse >= size) {
    if (better >= worse) better--;
    else worse--;
  }
  return [better, worse];
}

const byTime = (times: number[]) =>
  times.map((_, i) => i).sort((a, b) => (times[a] === times[b] ? a - b : times[a]! - times[b]!));

function trimmedIndices(times: number[], options: StatsOptions): number[] {
  const [better, worse] = trimCounts(times.length, options);
  const order = byTime(times);
  return [...order.slice(0, better), ...order.slice(order.length - worse)].sort((a, b) => a - b);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

function rolling(singles: number[], size: number, value: (window: number[]) => number): StatValue[] {
  return singles.map((_, i) => (i + 1 < size ? null : value(singles.slice(i + 1 - size, i + 1))));
}

function trimmedAverage(window: number[], options: StatsOptions): number {
  const [better, worse] = trimCounts(window.length, options);
  const sorted = byTime(window).map((i) => window[i]!);
  return mean(sorted.slice(better, sorted.length - worse));
}

function bestIndex(values: StatValue[]): number | null {
  let best: number | null = null;
  values.forEach((v, i) => {
    if (v !== null && (best === null || v < values[best]!)) best = i;
  });
  return best;
}

const WINDOW: Record<Measure, number> = { single: 1, mo3: 3, ao5: 5, ao12: 12, ao100: 100 };

export function computeStats(solves: Solve[], options: StatsOptions = WCA_STATS): Stats {
  const singles = solves.map((s) => statTime(s, options.milli));
  const average = (w: number[]) => trimmedAverage(w, options);
  const series: Record<Measure, StatValue[]> = {
    single: singles,
    mo3: rolling(singles, 3, mean),
    ao5: rolling(singles, 5, average),
    ao12: rolling(singles, 12, average),
    ao100: rolling(singles, 100, average),
  };
  const current = {} as Measures;
  const best = {} as Measures;
  const bestAt = {} as Record<Measure, number | null>;
  for (const k of Object.keys(series) as Measure[]) {
    current[k] = series[k].at(-1) ?? null;
    const end = bestIndex(series[k]);
    best[k] = end === null ? null : series[k][end]!;
    bestAt[k] = end === null ? null : end + 1 - WINDOW[k];
  }
  const finished = singles.filter(Number.isFinite);
  const rows = singles.map((time, i) => ({ time, ao5: series.ao5[i] ?? null, ao12: series.ao12[i] ?? null }));
  const overall = finished.length ? mean(finished) : null;
  return { count: solves.length, mean: overall, current, best, bestAt, rows, solves, options };
}

export function roundAt(stats: Stats, measure: Measure, start: number): Round {
  const solves = stats.solves.slice(start, start + WINDOW[measure]);
  const isMean = measure === "single" || measure === "mo3";
  const times = solves.map((s) => statTime(s, stats.options.milli));
  const trimmed = new Set(isMean ? [] : trimmedIndices(times, stats.options));
  const value = computeStats(solves, stats.options).current[measure];
  return { measure, start, solves, trimmed, value };
}

export function findRound(stats: Stats, measure: Measure, which: "current" | "best"): Round | null {
  const start = which === "current" ? stats.count - WINDOW[measure] : stats.bestAt[measure];
  if (stats[which][measure] === null || start === null) return null;
  return roundAt(stats, measure, start);
}

export function personalBests(stats: Stats): Set<number> {
  const out = new Set<number>();
  let best = Infinity;
  stats.rows.forEach((row, i) => {
    if (row.time < best) {
      best = row.time;
      out.add(i);
    }
  });
  return out;
}
