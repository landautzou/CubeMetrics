import type { CaseKey } from "../storage/solveStore";
import { CROSS, caseFor } from "./cases";

export interface Try {
  key: CaseKey;
  ms: number;
  at: number;
  dnf?: true;
}

const MOST_KEPT = 3000;
const LAST = 5;

const isFields = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;

export function triesFrom(raw: unknown): readonly Try[] {
  if (!Array.isArray(raw)) return [];
  const read = (raw as unknown[]).flatMap((one) => {
    if (!isFields(one)) return [];
    const { key, ms, at, dnf } = one;
    if (typeof key !== "string" || (key !== CROSS && !caseFor(key)) || !isTime(ms) || !isTime(at)) return [];
    return [{ key, ms, at, ...(dnf === true ? { dnf: true as const } : {}) }];
  });
  return withTries([], read);
}

export function withTries(tries: readonly Try[], more: readonly Try[]): readonly Try[] {
  const byTime = new Map([...more, ...tries].map((one) => [one.at, one]));
  return [...byTime.values()].sort((a, b) => a.at - b.at).slice(-MOST_KEPT);
}

export interface CaseTries {
  key: CaseKey;
  tries: readonly Try[];
  best: number | null;
  mean: number | null;
  lately: number | null;
}

const meanOf = (times: readonly number[]) =>
  times.length === 0 ? null : times.reduce((sum, ms) => sum + ms, 0) / times.length;

export function byCase(tries: readonly Try[]): CaseTries[] {
  const groups = new Map<CaseKey, Try[]>();
  for (const one of [...tries].reverse()) groups.set(one.key, [...(groups.get(one.key) ?? []), one]);
  return [...groups].map(([key, own]) => {
    const times = own.filter(({ dnf }) => !dnf).map(({ ms }) => ms);
    return {
      key,
      tries: own,
      best: times.length === 0 ? null : Math.min(...times),
      mean: meanOf(times),
      lately: times.length < LAST ? null : meanOf(times.slice(0, LAST)),
    };
  });
}
