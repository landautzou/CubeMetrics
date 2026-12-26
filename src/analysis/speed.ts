import type { AnalysisRecord } from "../storage/solveStore";

export interface Gap {
  from: number;
  to: number;
}

export type Timed = Pick<AnalysisRecord, "moves" | "steps"> & { gaps?: readonly Gap[] };

const SPREAD = 260;

export const isSeen = (at: number, gaps: readonly Gap[] = []) => !gaps.some(({ from, to }) => at >= from && at <= to);

export const turnsSeen = ({ moves, gaps }: Timed): number[] =>
  moves.filter(({ move, at }) => !/^[xyz]/.test(move) && isSeen(at, gaps)).map((event) => event.at);

export function seenParts(start: number, end: number, gaps: readonly Gap[] = []): [from: number, to: number][] {
  const parts: [number, number][] = [];
  let at = start;
  for (const { from, to } of gaps) {
    if (to <= at || from >= end) continue;
    if (from > at) parts.push([at, from]);
    at = to;
  }
  if (at < end) parts.push([at, end]);
  return parts;
}

export function turnRate(turns: readonly number[], gaps: readonly Gap[] = []): number {
  if (turns.length < 2) return 0;
  const time = seenParts(turns[0]!, turns.at(-1)!, gaps).reduce((sum, [from, to]) => sum + to - from, 0);
  return time > 0 ? ((turns.length - 1) / time) * 1000 : 0;
}

export const averageTps = (record: Timed): number =>
  record.steps.length === 0 ? 0 : turnRate(turnsSeen(record), record.gaps);

function shareBelow(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const series = 0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)));
  const tail = 0.3989423 * Math.exp((-z * z) / 2) * t * series;
  return z > 0 ? 1 - tail : tail;
}

export function speedAt(record: Timed, at: number, turns = turnsSeen(record)): number {
  const weight = turns.reduce((sum, turn) => sum + Math.exp(-0.5 * ((at - turn) / SPREAD) ** 2), 0);
  const seen = (record.gaps ?? []).reduce(
    (share, { from, to }) => share - shareBelow((to - at) / SPREAD) + shareBelow((from - at) / SPREAD),
    1,
  );
  return (weight / (SPREAD * Math.sqrt(2 * Math.PI)) / seen) * 1000;
}
