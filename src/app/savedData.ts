import { settingsFrom, type Settings } from "../settings/settings";
import { placesFrom, type Places } from "../hands/places";
import type { Store } from "../storage/solveStore";
import { trainingFrom, type Training } from "../training/progress";
import { journalFrom, keysFrom, type Journal } from "../sync/journal";
import { camerasFrom, packCameras, type Cameras } from "../video/cameras";

const SETTINGS_KEY = "cubemetrics.settings";
const OLD_WRISTS_KEY = "cubemetrics.wrists";
const CAMERAS_KEY = "cubemetrics.cameras";
const TRAINING_KEY = "cubemetrics.training";
const JOURNAL_KEY = "cubemetrics.sync";
const TO_DELETE_KEY = "cubemetrics.sync.deleted";
const SESSION_KEY = "cubemetrics.session";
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

export const loadOldWrists = (storage: Store): Places | null => placesFrom(read(storage, OLD_WRISTS_KEY));

export const loadCameras = (storage: Store): Cameras => camerasFrom(read(storage, CAMERAS_KEY));

export const saveCameras = (storage: Store, cameras: Cameras) => write(storage, CAMERAS_KEY, packCameras(cameras));

export const loadTraining = (storage: Store): Training => trainingFrom(read(storage, TRAINING_KEY));

export const saveTraining = (storage: Store, training: Training) => write(storage, TRAINING_KEY, training);

export function saveSettings(storage: Store, settings: Settings) {
  write(storage, SETTINGS_KEY, settings);
}

export function loadSession(storage: Store): string | null {
  const saved = read(storage, SESSION_KEY);
  return typeof saved === "string" && saved !== "" ? saved : null;
}

export const saveSession = (storage: Store, name: string) => write(storage, SESSION_KEY, name);

export const loadJournal = (storage: Store): Journal | null => journalFrom(read(storage, JOURNAL_KEY));

export const saveJournal = (storage: Store, journal: Journal) => storage.setItem(JOURNAL_KEY, JSON.stringify(journal));

export const loadToDelete = (storage: Store): string[] => keysFrom(read(storage, TO_DELETE_KEY));

export const saveToDelete = (storage: Store, keys: readonly string[]) => write(storage, TO_DELETE_KEY, keys);

export function forgetJournal(storage: Store) {
  storage.removeItem(JOURNAL_KEY);
  storage.removeItem(TO_DELETE_KEY);
}
