import { PENALTIES, type Solve } from "../stats/stats";
import { settingsFrom, type Settings } from "../settings/settings";
import type { Store } from "../platform/browser";

const SOLVES_KEY = "cubemetrics.solves";
const SETTINGS_KEY = "cubemetrics.settings";
const OLD_INSPECTION_KEY = "cubemetrics.inspection";

function isSolve(value: unknown): value is Solve {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.ms === "number" &&
    Number.isFinite(v.ms) &&
    (PENALTIES as readonly unknown[]).includes(v.penalty) &&
    typeof v.scramble === "string" &&
    typeof v.date === "number" &&
    (v.comment === undefined || typeof v.comment === "string")
  );
}

function read(storage: Store, key: string): unknown {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function write(storage: Store, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {}
}

function takeOldInspection(storage: Store): Settings["useIns"] | null {
  let old: string | null;
  try {
    old = storage.getItem(OLD_INSPECTION_KEY);
  } catch {
    return null;
  }
  if (old === null) return null;
  try {
    storage.removeItem(OLD_INSPECTION_KEY);
  } catch {}
  return old === "on" ? "up" : "n";
}

export function loadSolves(storage: Store): Solve[] {
  const saved = read(storage, SOLVES_KEY);
  return Array.isArray(saved) ? saved.filter(isSolve) : [];
}

export function saveSolves(storage: Store, solves: Solve[]) {
  write(storage, SOLVES_KEY, solves);
}

export function loadSettings(storage: Store): Settings {
  const saved = read(storage, SETTINGS_KEY);
  const record: Record<string, unknown> =
    typeof saved === "object" && saved !== null && !Array.isArray(saved) ? { ...saved } : {};
  const oldInspection = takeOldInspection(storage);
  if (oldInspection !== null && !("useIns" in record)) record.useIns = oldInspection;
  return settingsFrom(record);
}

export function saveSettings(storage: Store, settings: Settings) {
  write(storage, SETTINGS_KEY, settings);
}
