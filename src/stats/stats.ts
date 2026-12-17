export type Penalty = "OK" | "+2" | "DNF";

export interface Solve {
  /** Raw timer reading in milliseconds; penalties are applied on read. */
  ms: number;
  penalty: Penalty;
  scramble: string;
  /** Unix time in seconds, as cstimer stores it. */
  date: number;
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
  /** One per solve, in solve order. */
  rows: Row[];
}

export function effectiveTime(solve: Solve): number {
  if (solve.penalty === "DNF") return Infinity;
  return solve.penalty === "+2" ? solve.ms + 2000 : solve.ms;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Value of the window ending at each index, or null where it doesn't fit. */
function rolling(singles: number[], size: number, value: (window: number[]) => number): StatValue[] {
  return singles.map((_, i) => (i + 1 < size ? null : value(singles.slice(i + 1 - size, i + 1))));
}

/** Drop the fastest and slowest 5% (at least one each), average the rest. */
function trimmedAverage(window: number[]): number {
  const trim = Math.ceil(window.length * 0.05);
  const sorted = [...window].sort((a, b) => (a === b ? 0 : a - b)); // Infinity - Infinity is NaN
  return mean(sorted.slice(trim, sorted.length - trim));
}

function bestOf(values: StatValue[]): StatValue {
  // A loop, not Math.min(...values): spreading a huge history overflows the call stack.
  let best: StatValue = null;
  for (const v of values) if (v !== null && (best === null || v < best)) best = v;
  return best;
}

export function computeStats(solves: Solve[]): Stats {
  const singles = solves.map(effectiveTime);
  const series: Record<keyof Measures, StatValue[]> = {
    single: singles,
    mo3: rolling(singles, 3, mean),
    ao5: rolling(singles, 5, trimmedAverage),
    ao12: rolling(singles, 12, trimmedAverage),
    ao100: rolling(singles, 100, trimmedAverage),
  };
  const current = {} as Measures;
  const best = {} as Measures;
  for (const k of Object.keys(series) as (keyof Measures)[]) {
    current[k] = series[k].at(-1) ?? null;
    best[k] = bestOf(series[k]);
  }
  const finished = singles.filter(Number.isFinite);
  const rows = singles.map((time, i) => ({ time, ao5: series.ao5[i] ?? null, ao12: series.ao12[i] ?? null }));
  return { count: solves.length, mean: finished.length ? mean(finished) : null, current, best, rows };
}
