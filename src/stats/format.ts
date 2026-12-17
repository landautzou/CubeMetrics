import type { Solve } from "./stats";

export interface TimeFormat {
  milli: boolean;
  format: "h" | "m" | "s";
}

export const DEFAULT_FORMAT: TimeFormat = { milli: false, format: "h" };

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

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

export function formatDiff(ms: number, f: TimeFormat = DEFAULT_FORMAT): string {
  const text = formatSingle(Math.abs(ms), f);
  if (/^[0.:]+$/.test(text)) return text;
  return (ms < 0 ? "-" : "+") + text;
}

export function formatSolve(solve: Solve, f: TimeFormat = DEFAULT_FORMAT): string {
  if (solve.penalty === "DNF") return "DNF";
  return solve.penalty === "+2" ? `${formatSingle(solve.ms + 2000, f)}+` : formatSingle(solve.ms, f);
}

export function formatStatSolve(solve: Solve, f: TimeFormat = DEFAULT_FORMAT): string {
  return solve.penalty === "DNF" ? `DNF(${formatSingle(solve.ms, f)})` : formatSolve(solve, f);
}

export function formatAverage(ms: number | null, f: TimeFormat = DEFAULT_FORMAT): string {
  if (ms === null) return "–";
  const unit = f.milli ? 1 : 10;
  return formatSingle(Math.round(ms / unit) * unit, f);
}

export function formatDate(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
