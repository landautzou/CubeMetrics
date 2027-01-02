import { mark } from "../formats/cstimer";
import type { AnalysisRecord, SavedSolve } from "../storage/solveStore";
import type { Solve } from "../stats/stats";

export function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (typeof value !== "object" || value === null) return value;
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, sorted(v)]));
}

export function printOf(value: unknown): string {
  const text = JSON.stringify(sorted(value)) ?? "";
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2654435761);
    b = Math.imul(b ^ code, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

export const keyOf = (solve: Solve) => `${solve.date}-${printOf(mark(solve))}`;

export function contentOf(solve: Solve): Solve {
  const { ms, penalty, scramble, date, comment, wrongScramble, firstScramble, session } = solve;
  return {
    ms,
    penalty,
    scramble,
    date,
    ...(comment ? { comment } : {}),
    ...(wrongScramble ? { wrongScramble } : {}),
    ...(firstScramble === undefined ? {} : { firstScramble }),
    ...(session === undefined ? {} : { session }),
  };
}

export const isBlank = (analysis: AnalysisRecord | null) => analysis === null || analysis.outcome === "none";

function gistOf(analysis: AnalysisRecord | null) {
  if (analysis === null || isBlank(analysis)) return null;
  const { outcome, solveStart, colour, reason, ending, moves, steps } = analysis;
  return [outcome, solveStart, colour, reason, ending ?? null, moves.length, moves.at(-1)?.at ?? null, steps.length];
}

export const solvePrint = (solve: SavedSolve | Solve, analysis: AnalysisRecord | null) =>
  printOf([contentOf(solve), gistOf(analysis)]);
