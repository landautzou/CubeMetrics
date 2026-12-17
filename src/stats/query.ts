import type { Row, Solve } from "./stats";
import { formatDate, formatSolve, type TimeFormat } from "../stats/format";

/** A solve-list column the list can be sorted by, fastest first; null is newest first. */
export type SortKey = "time" | "ao5" | "ao12" | null;

const squash = (s: string) => s.toLowerCase().replace(/\s+/g, " ");

function matches(q: string, index: number, solve: Solve, format: TimeFormat): boolean {
  const time = formatSolve(solve, format);
  if (/^\d+$/.test(q)) return String(index + 1) === q || time.startsWith(q);
  if (/^\+2$/.test(q)) return solve.penalty === "+2";
  if (!/[a-z]/i.test(q)) {
    if (q.includes("-")) return formatDate(solve.date).startsWith(q);
    return time.startsWith(q);
  }
  const lower = squash(q);
  return (
    (lower === "dnf" && solve.penalty === "DNF") ||
    squash(solve.scramble).includes(lower) ||
    squash(solve.comment ?? "").includes(lower)
  );
}

/**
 * The solve indices the list shows, in order: those matching the search, either
 * newest first or fastest first by a column (DNFs and missing values last, the
 * newer solve first on a tie).
 */
export function queryList(solves: Solve[], rows: Row[], query: string, sort: SortKey, format: TimeFormat): number[] {
  const q = query.trim();
  const shown: number[] = [];
  for (let i = solves.length - 1; i >= 0; i--) if (!q || matches(q, i, solves[i]!, format)) shown.push(i);
  if (sort === null) return shown;
  const value = (i: number) => rows[i]![sort] ?? Infinity;
  // Newest first already; a stable sort keeps that order on ties.
  return shown.sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    return va === vb ? 0 : va - vb;
  });
}
