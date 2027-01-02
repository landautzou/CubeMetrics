import type { AnalysisRecord } from "../storage/solveStore";
import type { StepName } from "../tracking/steps";
import { seenInFull } from "./recap";

export const RANGES = ["month", "year", "all"] as const;
export type Range = (typeof RANGES)[number];
export type Unit = "day" | "week" | "month";

export const PHASES = ["cross", "F2L", "OLL", "PLL"] as const;
export type Phase = (typeof PHASES)[number];

export interface Point {
  at: number;
  mean: number;
  count: number;
}

export interface Change {
  solves: number;
  was: number;
  now: number;
}

export interface Line {
  points: Point[];
  change: Change | null;
}

export interface Progress extends Line {
  unit: Unit;
  count: number;
  phases: (Line & { phase: Phase })[];
}

interface Timed {
  at: number;
  time: number;
}

export const POINT_LEAST = 5;
const COMPARED = 50;
const COMPARED_LEAST = 12;
const PHASE_LEAST = 5;
const DAY_MS = 86_400_000;
const DAYS: Record<Exclude<Range, "all">, number> = { month: 30, year: 365 };
const DAILY_UP_TO = 45;
const WEEKLY_UP_TO = 300;

const STEPS_OF: Record<Phase, { parts: readonly StepName[]; needed: readonly StepName[] }> = {
  cross: { parts: ["cross"], needed: ["cross"] },
  F2L: { parts: ["pair 1", "pair 2", "pair 3", "pair 4"], needed: ["pair 1", "pair 2", "pair 3", "pair 4"] },
  OLL: { parts: ["edges", "oll"], needed: ["oll"] },
  PLL: { parts: ["corners", "pll"], needed: ["pll"] },
};

const mean = (values: readonly number[]) => values.reduce((total, value) => total + value, 0) / values.length;

export function startOfUnit(at: number, unit: Unit): number {
  const day = new Date(at);
  day.setHours(0, 0, 0, 0);
  if (unit === "week") day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  if (unit === "month") day.setDate(1);
  return day.getTime();
}

export function nextUnit(at: number, unit: Unit): number {
  const day = new Date(at);
  if (unit === "month") day.setMonth(day.getMonth() + 1);
  else day.setDate(day.getDate() + (unit === "week" ? 7 : 1));
  return day.getTime();
}

function phaseTime(record: AnalysisRecord, phase: Phase): number | null {
  const { parts, needed } = STEPS_OF[phase];
  const mine = record.steps.filter(({ name }) => parts.includes(name));
  if (!needed.every((name) => mine.some((step) => step.name === name))) return null;
  if (!mine.every((step) => seenInFull(step, record.gaps))) return null;
  return mine.reduce((total, step) => total + step.end - step.start, 0);
}

function pointsOf(timed: readonly Timed[], unit: Unit): Point[] {
  const buckets = new Map<number, number[]>();
  for (const { at, time } of timed) {
    const start = startOfUnit(at, unit);
    buckets.set(start, [...(buckets.get(start) ?? []), time]);
  }
  return [...buckets]
    .filter(([, times]) => times.length >= POINT_LEAST)
    .map(([at, times]) => ({ at, mean: mean(times), count: times.length }))
    .sort((a, b) => a.at - b.at);
}

function changeOf(timed: readonly Timed[], least: number): Change | null {
  const solves = Math.min(COMPARED, Math.floor(timed.length / 2));
  if (solves < least) return null;
  const times = timed.map(({ time }) => time);
  return { solves, was: mean(times.slice(0, solves)), now: mean(times.slice(-solves)) };
}

export function overTime(input: {
  solves: readonly { id: number; date: number; time: number }[];
  history: readonly AnalysisRecord[];
  range: Range;
  today: Date;
}): Progress {
  const { solves, history, range, today } = input;
  const from = range === "all" ? 0 : startOfUnit(today.getTime(), "day") - DAYS[range] * DAY_MS;
  const chosen = solves
    .map(({ id, date, time }) => ({ id, at: date * 1000, time }))
    .filter(({ at, time }) => at >= from && Number.isFinite(time))
    .sort((a, b) => a.at - b.at);
  const days = chosen.length > 0 ? (chosen.at(-1)!.at - chosen[0]!.at) / DAY_MS : 0;
  const unit: Unit = days <= DAILY_UP_TO ? "day" : days <= WEEKLY_UP_TO ? "week" : "month";
  const records = new Map(history.map((record) => [record.id, record]));
  return {
    unit,
    count: chosen.length,
    points: pointsOf(chosen, unit),
    change: changeOf(chosen, COMPARED_LEAST),
    phases: PHASES.map((phase) => {
      const timed = chosen.flatMap(({ id, at }) => {
        const record = records.get(id);
        const time = record ? phaseTime(record, phase) : null;
        return time === null ? [] : [{ at, time }];
      });
      return { phase, points: pointsOf(timed, unit), change: changeOf(timed, PHASE_LEAST) };
    }),
  };
}
