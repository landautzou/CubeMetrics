import type { Solve } from "../stats/stats";

/** The global display settings that change how a time is written. */
export interface TimeFormat {
  /** "Use milliseconds": three decimals instead of two. */
  milli: boolean;
  /** "Time format": hh:mm:ss.XX, mm:ss.XX or ss.XX. */
  format: "h" | "m" | "s";
}

export const DEFAULT_FORMAT: TimeFormat = { milli: false, format: "h" };

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** A single time, truncated to hundredths (or milliseconds) like a speedcubing timer. Infinity is DNF. */
export function formatSingle(ms: number, f: TimeFormat = DEFAULT_FORMAT): string {
  if (!Number.isFinite(ms)) return "DNF";
  const perSecond = f.milli ? 1000 : 100;
  const units = Math.floor(ms / (f.milli ? 1 : 10));
  const fraction = pad(units % perSecond, f.milli ? 3 : 2);
  let seconds = Math.floor(units / perSecond);
  let minutes = 0;
  let hours = 0;
  if (f.format !== "s") {
    minutes = Math.floor(seconds / 60);
    seconds %= 60;
    if (f.format === "h") {
      hours = Math.floor(minutes / 60);
      minutes %= 60;
    }
  }
  if (hours) return `${hours}:${pad(minutes)}:${pad(seconds)}.${fraction}`;
  if (minutes) return `${minutes}:${pad(seconds)}.${fraction}`;
  return `${seconds}.${fraction}`;
}

/** Signed difference in seconds: "-0.56", "+1.56", "0.00". */
export function formatDiff(ms: number, f: TimeFormat = DEFAULT_FORMAT): string {
  const text = formatSingle(Math.abs(ms), f);
  if (/^[0.:]+$/.test(text)) return text;
  return (ms < 0 ? "-" : "+") + text;
}

/** A solve as cstimer lists it: "12.34", "14.34+" for a +2, "DNF". */
export function formatSolve(solve: Solve, f: TimeFormat = DEFAULT_FORMAT): string {
  if (solve.penalty === "DNF") return "DNF";
  return solve.penalty === "+2" ? `${formatSingle(solve.ms + 2000, f)}+` : formatSingle(solve.ms, f);
}

/** A solve as cstimer's statistics text writes it: a DNF keeps its time, "DNF(0.89)". */
export function formatStatSolve(solve: Solve, f: TimeFormat = DEFAULT_FORMAT): string {
  return solve.penalty === "DNF" ? `DNF(${formatSingle(solve.ms, f)})` : formatSolve(solve, f);
}

/** An average or mean, rounded to hundredths (WCA rule). null is "–", Infinity is DNF. */
export function formatAverage(ms: number | null, f: TimeFormat = DEFAULT_FORMAT): string {
  if (ms === null) return "–";
  const unit = f.milli ? 1 : 10;
  return formatSingle(Math.round(ms / unit) * unit, f);
}

/** Unix seconds as local "YYYY-MM-DD HH:MM:SS". */
export function formatDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
