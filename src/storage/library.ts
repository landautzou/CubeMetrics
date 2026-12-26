import {
  ANALYSIS_KEY,
  SOLVES_KEY,
  hasLocalSolves,
  loadLocalAnalysis,
  loadLocalSolves,
  localSolveStore,
} from "./localSolves";
import type { AnalysisRecord, SavedSolve, SolveStore, StorageEstimate, StoredSolve, Store } from "./solveStore";
import type { PackedClip } from "../tracking/readings";

const MIGRATED_KEY = "cubemetrics.migrated";
const PERSISTENCE_KEY = "cubemetrics.persistence";

const NO_DATABASE =
  "This browser's database (IndexedDB) can't be opened, so times are kept in local storage, which holds about 5,000 solves, and video can't be saved.";
const NOT_MOVED =
  "Your times could not be moved to the new store, so they stay in local storage for now. Nothing was lost. Video can't be saved until they move; reload to try again.";
const LOCAL_VIDEO = "times are kept in local storage, which can't hold video.";
const NO_ROOM = "Video not saved: the browser ran out of room for this site. Delete saved videos or free disk space.";

export interface Library {
  store: SolveStore;
  solves: SavedSolve[];
  notices: string[];
}

function tryStorage(action: () => void) {
  try {
    action();
  } catch {}
}

function migrated(storage: Store): boolean {
  try {
    return storage.getItem(MIGRATED_KEY) !== null;
  } catch {
    return false;
  }
}

export function analysisFor(
  solve: Pick<SavedSolve, "id" | "ms" | "penalty">,
  finishedAt: number,
  inspectionMs: number | null,
): AnalysisRecord {
  const solveStart = finishedAt - solve.ms;
  return {
    id: solve.id,
    solveStart,
    inspectionStart: inspectionMs === null ? null : solveStart - inspectionMs,
    ms: solve.ms,
    penalty: solve.penalty,
    videoStart: null,
    outcome: "none",
    colour: null,
    hold: [],
    reason: null,
    read: null,
    moves: [],
    steps: [],
  };
}

export function inOrder(solves: readonly SavedSolve[]): SavedSolve[] {
  const timed = solves.filter((s) => !s.imported).sort((a, b) => a.id - b.id);
  const imported = solves.filter((s) => s.imported).sort((a, b) => a.date - b.date || a.id - b.id);
  let next = 0;
  const merged = timed.flatMap((solve) => {
    const first = next;
    while (next < imported.length && imported[next]!.date < solve.date) next++;
    return [...imported.slice(first, next), solve];
  });
  return [...merged, ...imported.slice(next)];
}

const totalMs = (solves: SavedSolve[]) => solves.reduce((sum, s) => sum + s.ms, 0);

function renumbered(storage: Store, firstId: number): StoredSolve[] {
  const kept = loadLocalAnalysis(storage);
  return loadLocalSolves(storage).map((old, i) => {
    const solve = { ...old, id: firstId + i };
    const analysis = kept.get(old.id);
    return { solve, analysis: analysis ? { ...analysis, id: solve.id } : analysisFor(solve, old.date * 1000, null) };
  });
}

async function moveLocalSolves(storage: Store, store: SolveStore, existing: SavedSolve[], firstMove: boolean) {
  if (firstMove) for (const solve of existing) await store.remove(solve.id);
  const kept = firstMove ? [] : existing;
  const moving = renumbered(storage, kept.reduce((max, s) => Math.max(max, s.id), 0) + 1);
  await store.addAll(moving);
  const expected = [...kept, ...moving.map((m) => m.solve)];
  const moved = await store.load();
  if (moved.length !== expected.length || totalMs(moved) !== totalMs(expected))
    throw new Error(`moved ${moved.length} of ${expected.length} solves`);
  tryStorage(() => storage.removeItem(SOLVES_KEY));
  tryStorage(() => storage.removeItem(ANALYSIS_KEY));
  return moved;
}

function stayLocal(storage: Store, primary: SolveStore, notice: string, videoProblem: string): Library {
  const store = localSolveStore(storage, primary, videoProblem);
  return { store, solves: inOrder(loadLocalSolves(storage)), notices: [notice] };
}

export async function openLibrary(primary: SolveStore, storage: Store): Promise<Library> {
  let solves: SavedSolve[];
  try {
    solves = await primary.load();
  } catch {
    return stayLocal(storage, primary, NO_DATABASE, LOCAL_VIDEO);
  }
  const firstMove = !migrated(storage);
  if (hasLocalSolves(storage)) {
    try {
      solves = await moveLocalSolves(storage, primary, solves, firstMove);
    } catch {
      return stayLocal(storage, primary, NOT_MOVED, LOCAL_VIDEO);
    }
  }
  tryStorage(() => storage.setItem(MIGRATED_KEY, "1"));
  return { store: primary, solves: inOrder(solves), notices: [] };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1_000) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1_000).toFixed(1)} kB`;
  if (bytes < 1_000_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
}

type Check = { ok: true } | { ok: false; message: string };

export function checkVideoSave(request: {
  size: number;
  saved: number;
  cap: number;
  estimate: StorageEstimate | null;
}): Check {
  const { size, saved, cap, estimate } = request;
  if (saved + size > cap)
    return {
      ok: false,
      message: `Video not saved: it would take saved video to ${formatBytes(saved + size)}, over your ${formatBytes(cap)} limit. Delete saved videos, or raise the limit in Settings.`,
    };
  const room = estimate && Math.max(0, estimate.quota - estimate.usage);
  if (room !== null && size > room)
    return {
      ok: false,
      message: `Video not saved: the browser has room for ${formatBytes(room)} more, and this video is ${formatBytes(size)}.`,
    };
  return { ok: true };
}

const isQuotaError = (error: unknown) => error instanceof DOMException && error.name === "QuotaExceededError";
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function saveVideo(
  store: SolveStore,
  solve: SavedSolve,
  video: Blob,
  limit: { cap: number; saved: number },
): Promise<{ ok: true; solve: SavedSolve } | { ok: false; message: string }> {
  if (store.videoProblem) return { ok: false, message: `Video not saved: ${store.videoProblem}` };
  const estimate = await store.estimate().catch(() => null);
  const check = checkVideoSave({ size: video.size, ...limit, estimate });
  if (!check.ok) return check;
  const ref = { id: `solve-${solve.id}`, bytes: video.size, type: video.type };
  try {
    await store.saveVideo(ref.id, video);
  } catch (error) {
    return { ok: false, message: isQuotaError(error) ? NO_ROOM : `Video not saved: ${reason(error)}` };
  }
  const withVideo = { ...solve, video: ref };
  try {
    await store.update(withVideo);
  } catch (error) {
    await store.deleteVideo(ref.id).catch(() => {});
    return { ok: false, message: `Video not saved: ${reason(error)}` };
  }
  return { ok: true, solve: withVideo };
}

export async function removeVideo(store: SolveStore, solve: SavedSolve): Promise<SavedSolve> {
  const { video, ...kept } = solve;
  if (video) await store.deleteVideo(video.id);
  await store.update(kept);
  return kept;
}

const readingsFile = (id: number) => `readings-${id}.json`;

export async function keepReadings(store: SolveStore, id: number, clip: PackedClip) {
  const named = { ...clip, name: `solve-${id}` };
  await store.saveVideo(readingsFile(id), new Blob([JSON.stringify(named)], { type: "application/json" }));
}

export const loadReadings = (store: SolveStore, id: number) => store.loadVideo(readingsFile(id));

export async function removeSolve(store: SolveStore, solve: SavedSolve) {
  if (solve.video) await store.deleteVideo(solve.video.id);
  await store.deleteVideo(readingsFile(solve.id));
  await store.remove(solve.id);
}

export async function checkPersistence(
  store: SolveStore,
  storage: Store,
): Promise<{ granted: boolean; firstAsk: boolean }> {
  let asked = false;
  try {
    asked = storage.getItem(PERSISTENCE_KEY) !== null;
  } catch {}
  if (asked) return { granted: await store.persisted().catch(() => false), firstAsk: false };
  const granted = await store.persist().catch(() => false);
  tryStorage(() => storage.setItem(PERSISTENCE_KEY, granted ? "granted" : "denied"));
  return { granted, firstAsk: true };
}
