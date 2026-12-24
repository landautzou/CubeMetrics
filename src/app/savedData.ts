import { settingsFrom, type Settings } from "../settings/settings";
import { packPlaces, placesFrom, type Places } from "../hands/places";
import type { Store } from "../storage/solveStore";

const SETTINGS_KEY = "cubemetrics.settings";
const WRISTS_KEY = "cubemetrics.wrists";
const OLD_INSPECTION_KEY = "cubemetrics.inspection";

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

export function loadSettings(storage: Store): Settings {
  const saved = read(storage, SETTINGS_KEY);
  const record: Record<string, unknown> =
    typeof saved === "object" && saved !== null && !Array.isArray(saved) ? { ...saved } : {};
  const oldInspection = takeOldInspection(storage);
  if (oldInspection !== null && !("useIns" in record)) record.useIns = oldInspection;
  return settingsFrom(record);
}

export const loadPlaces = (storage: Store): Places | null => placesFrom(read(storage, WRISTS_KEY));

export const savePlaces = (storage: Store, places: Places) => write(storage, WRISTS_KEY, packPlaces(places));

export function saveSettings(storage: Store, settings: Settings) {
  write(storage, SETTINGS_KEY, settings);
}
