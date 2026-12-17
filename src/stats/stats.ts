export type Penalty = "OK" | "+2" | "DNF";

export interface Solve {
  /** Raw timer reading in milliseconds; penalties are applied on read. */
  ms: number;
  penalty: Penalty;
  scramble: string;
  /** Unix time in seconds, as cstimer stores it. */
  date: number;
  /** The solve popup's comment; older saved solves have none. */
  comment?: string;
}

/** A value in ms. Infinity means DNF; null means not enough solves yet. */
export type StatValue = number | null;

export interface Measures {
  single: StatValue;
  mo3: StatValue;
  ao5: StatValue;
  ao12: StatValue;
  ao100: StatValue;
}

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
  /** Index of the first solve in each best window (the best solve, for single). */
  bestAt: Record<keyof Measures, number | null>;
  /** One per solve, in solve order. */
  rows: Row[];
}

export function effectiveTime(solve: Solve): number {
  if (solve.penalty === "DNF") return Infinity;
  return solve.penalty === "+2" ? solve.ms + 2000 : solve.ms;
}

/**
 * How averages are taken. Trim values are cstimer's choices: a count ("0" to
 * "5") or a percentage ("5%"); "50%" is the median. "auto" on the worse side
 * means the same as the better side.
 */
export interface StatsOptions {
  trimBetter: string;
  trimWorse: string;
  /** "Use milliseconds": times keep their milliseconds instead of being cut to hundredths. */
  milli: boolean;
}

export const WCA_STATS: StatsOptions = { trimBetter: "5%", trimWorse: "auto", milli: false };

/** A solve's time as cstimer's statistics see it: cut to hundredths unless milliseconds are on. */
export function statTime(solve: Solve, milli: boolean): number {
  const t = effectiveTime(solve);
  const unit = milli ? 1 : 10;
  return Number.isFinite(t) ? Math.floor(t / unit) * unit : t;
}

function trimCount(size: number, trim: string): number {
  if (trim === "50%") return size >> 1;
  if (trim.endsWith("%")) return Math.ceil((size / 100) * Number(trim.slice(0, -1)));
  return Number(trim) || 0;
}

/** Solves dropped from each end of a window of `size`, as cstimer's TimeStat counts them. */
function trimCounts(size: number, options: StatsOptions): [number, number] {
  let better = trimCount(size, options.trimBetter);
  let worse = trimCount(size, options.trimWorse === "auto" ? options.trimBetter : options.trimWorse);
  if (better + worse === size) return [Math.max(better - 1, 0), Math.max(worse - 1, 0)];
  // More than the window holds: trim down to its middle.
  while (better + worse >= size) {
    if (better >= worse) better--;
    else worse--;
  }
  return [better, worse];
}

const byTime = (times: number[]) =>
  times.map((_, i) => i).sort((a, b) => (times[a] === times[b] ? a - b : times[a]! - times[b]!)); // Infinity - Infinity is NaN

/** Indices (in window order) of the solves an average drops: the best ones, then the worst. */
export function trimmedIndices(times: number[], options: StatsOptions = WCA_STATS): number[] {
  const [better, worse] = trimCounts(times.length, options);
  const order = byTime(times);
  return [...order.slice(0, better), ...order.slice(order.length - worse)].sort((a, b) => a - b);
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Value of the window ending at each index, or null where it doesn't fit. */
function rolling(singles: number[], size: number, value: (window: number[]) => number): StatValue[] {
  return singles.map((_, i) => (i + 1 < size ? null : value(singles.slice(i + 1 - size, i + 1))));
}

function trimmedAverage(window: number[], options: StatsOptions): number {
  const [better, worse] = trimCounts(window.length, options);
  const sorted = byTime(window).map((i) => window[i]!);
  return mean(sorted.slice(better, sorted.length - worse));
}

/** Index of the best value (the first, on a tie), or null when there is none. */
function bestIndex(values: StatValue[]): number | null {
  // A loop, not Math.min(...values): spreading a huge history overflows the call stack.
  let best: number | null = null;
  values.forEach((v, i) => {
    if (v !== null && (best === null || v < values[best]!)) best = i;
  });
  return best;
}

export const WINDOW: Record<keyof Measures, number> = { single: 1, mo3: 3, ao5: 5, ao12: 12, ao100: 100 };

export function computeStats(solves: Solve[], options: StatsOptions = WCA_STATS): Stats {
  const singles = solves.map((s) => statTime(s, options.milli));
  const average = (w: number[]) => trimmedAverage(w, options);
  const series: Record<keyof Measures, StatValue[]> = {
    single: singles,
    mo3: rolling(singles, 3, mean),
    ao5: rolling(singles, 5, average),
    ao12: rolling(singles, 12, average),
    ao100: rolling(singles, 100, average),
  };
  const current = {} as Measures;
  const best = {} as Measures;
  const bestAt = {} as Record<keyof Measures, number | null>;
  for (const k of Object.keys(series) as (keyof Measures)[]) {
    current[k] = series[k].at(-1) ?? null;
    const end = bestIndex(series[k]);
    best[k] = end === null ? null : series[k][end]!;
    bestAt[k] = end === null ? null : end + 1 - WINDOW[k];
  }
  const finished = singles.filter(Number.isFinite);
  const rows = singles.map((time, i) => ({ time, ao5: series.ao5[i] ?? null, ao12: series.ao12[i] ?? null }));
  return { count: solves.length, mean: finished.length ? mean(finished) : null, current, best, bestAt, rows };
}
