export type FrameRateStandard = 30 | 60;

export type FrameRateVerdict =
  { kind: "accepted"; fps: number; standard: FrameRateStandard } | { kind: "rejected"; fps: number };

export interface FrameSample {
  time: number;
  width: number;
  height: number;
}

export const FRAMES_TO_MEASURE = 30;

const LOWEST_60 = 57;
const LOWEST_30 = 28.5;

export function measureFrameRate(timesInSeconds: readonly number[]): number | null {
  const intervals = timesInSeconds
    .slice(1)
    .map((time, i) => time - timesInSeconds[i]!)
    .filter((interval) => interval > 0)
    .sort((a, b) => a - b);
  if (intervals.length < 2) return null;
  const middle = intervals.length / 2;
  const median = Number.isInteger(middle)
    ? (intervals[middle - 1]! + intervals[middle]!) / 2
    : intervals[Math.floor(middle)]!;
  return 1 / median;
}

export function classifyFrameRate(fps: number): FrameRateVerdict {
  if (fps >= LOWEST_60) return { kind: "accepted", fps, standard: 60 };
  if (fps >= LOWEST_30) return { kind: "accepted", fps, standard: 30 };
  return { kind: "rejected", fps };
}
