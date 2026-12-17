import type { Solve } from "../stats/stats";

/** A single time, truncated to hundredths like a speedcubing timer. Infinity is DNF. */
export function formatSingle(ms: number): string {
  if (!Number.isFinite(ms)) return "DNF";
  const cs = Math.floor(ms / 10);
  const minutes = Math.floor(cs / 6000);
  const seconds = ((cs % 6000) / 100).toFixed(2);
  return minutes ? `${minutes}:${seconds.padStart(5, "0")}` : seconds;
}

/** Signed difference in seconds: "-0.56", "+1.56", "0.00". */
export function formatDiff(ms: number): string {
  const text = (Math.abs(ms) / 1000).toFixed(2);
  if (text === "0.00") return text;
  return (ms < 0 ? "-" : "+") + text;
}

/** A solve as cstimer lists it: "12.34", "14.34+" for a +2, "DNF". */
export function formatSolve(solve: Solve): string {
  if (solve.penalty === "DNF") return "DNF";
  return solve.penalty === "+2" ? `${formatSingle(solve.ms + 2000)}+` : formatSingle(solve.ms);
}

/** An average or mean, rounded to hundredths (WCA rule). null is "–", Infinity is DNF. */
export function formatAverage(ms: number | null): string {
  if (ms === null) return "–";
  return formatSingle(Math.round(ms / 10) * 10);
}
