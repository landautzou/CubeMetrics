import { PENALTIES } from "../stats/stats";
import {
  isId,
  parseAnalysis,
  type AnalysisRecord,
  type SavedSolve,
  type StorageAccess,
  type SolveStore,
  type Store,
} from "./solveStore";

export const SOLVES_KEY = "cubemetrics.solves";
export const ANALYSIS_KEY = "cubemetrics.analysis";

export function isSolve(value: unknown): value is Omit<SavedSolve, "id"> & { id?: unknown } {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.ms === "number" &&
    Number.isFinite(v.ms) &&
    (PENALTIES as readonly unknown[]).includes(v.penalty) &&
    typeof v.scramble === "string" &&
    typeof v.date === "number" &&
    (v.comment === undefined || typeof v.comment === "string") &&
    (v.wrongScramble === undefined || v.wrongScramble === true) &&
    (v.firstScramble === undefined || typeof v.firstScramble === "string") &&
    (v.session === undefined || (typeof v.session === "string" && v.session !== ""))
  );
}

export function readJson(storage: Store, key: string): unknown {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

export function hasLocalSolves(storage: Store): boolean {
  try {
    return storage.getItem(SOLVES_KEY) !== null;
  } catch {
    return false;
  }
}

export function ownIds(ids: readonly unknown[]): number[] {
  const taken = new Set<number>();
  let next = ids.reduce<number>((max, id) => (isId(id) ? Math.max(max, id) : max), 0) + 1;
  return ids.map((id) => {
    const own = isId(id) && !taken.has(id) ? id : next++;
    taken.add(own);
    return own;
  });
}

export function loadLocalSolves(storage: Store): SavedSolve[] {
  const saved = readJson(storage, SOLVES_KEY);
  if (!Array.isArray(saved)) return [];
  const solves = saved.filter(isSolve);
  const ids = ownIds(solves.map(({ id }) => id));
  return solves.map((solve, i) => ({ ...solve, id: ids[i]! }));
}

export function loadLocalAnalysis(storage: Store): Map<number, AnalysisRecord> {
  const saved = readJson(storage, ANALYSIS_KEY);
  const records = Array.isArray(saved) ? saved.flatMap((r) => parseAnalysis(r) ?? []) : [];
  return new Map(records.map((r) => [r.id, r]));
}

export function localSolveStore(storage: Store, access: StorageAccess, videoProblem: string): SolveStore {
  let solves = loadLocalSolves(storage);
  const analysis = loadLocalAnalysis(storage);
  const writeAnalysis = () => storage.setItem(ANALYSIS_KEY, JSON.stringify([...analysis.values()]));
  const write = (next: SavedSolve[]) => {
    storage.setItem(SOLVES_KEY, JSON.stringify(next));
    solves = next;
    try {
      writeAnalysis();
    } catch {}
  };
  const unavailable = async () => {
    throw new Error(videoProblem);
  };
  return {
    videoProblem,
    load: async () => solves,
    add: async (solve, record) => {
      analysis.set(solve.id, record);
      write([...solves.filter((s) => s.id !== solve.id), solve]);
    },
    addAll: async (entries) => {
      for (const entry of entries) analysis.set(entry.solve.id, entry.analysis);
      const added = new Set(entries.map((e) => e.solve.id));
      write([...solves.filter((s) => !added.has(s.id)), ...entries.map((e) => e.solve)]);
    },
    update: async (solve) => write(solves.map((s) => (s.id === solve.id ? solve : s))),
    updateAll: async (changed) => {
      const next = new Map(changed.map((solve) => [solve.id, solve]));
      write(solves.map((solve) => next.get(solve.id) ?? solve));
    },
    remove: async (id) => {
      analysis.delete(id);
      write(solves.filter((s) => s.id !== id));
    },
    loadAnalysis: async (id) => analysis.get(id) ?? null,
    saveAnalysis: async (record) => {
      if (!solves.some((s) => s.id === record.id)) return;
      analysis.set(record.id, record);
      writeAnalysis();
    },
    analyses: async () => [...analysis.values()].sort((a, b) => a.id - b.id),
    saveVideo: unavailable,
    loadVideo: async () => null,
    deleteVideo: async () => {},
    estimate: access.estimate,
    persisted: access.persisted,
    persist: access.persist,
  };
}
