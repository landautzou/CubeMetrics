import type { Penalty, Solve } from "../stats/stats";

/** The part of localStorage the app uses. */
export type Store = Pick<Storage, "getItem" | "setItem">;

export const SOLVES_KEY = "cubemetrics.solves";

const PENALTIES: readonly unknown[] = ["OK", "+2", "DNF"] satisfies Penalty[];

function isSolve(value: unknown): value is Solve {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.ms === "number" &&
    Number.isFinite(v.ms) &&
    PENALTIES.includes(v.penalty) &&
    typeof v.scramble === "string" &&
    typeof v.date === "number" &&
    (v.comment === undefined || typeof v.comment === "string")
  );
}

/** Storage can be full or blocked (private browsing); keep the session running either way. */
export function save(storage: Store, key: string, value: string) {
  try {
    storage.setItem(key, value);
  } catch {
    // nothing to do: the data stays in memory for this session
  }
}

export function loadSolves(storage: Store): Solve[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(SOLVES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isSolve) : [];
  } catch {
    return [];
  }
}
