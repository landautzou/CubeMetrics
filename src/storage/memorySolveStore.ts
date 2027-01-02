import type { AnalysisRecord, SavedSolve, SolveStore, StorageEstimate } from "./solveStore";

interface MemoryOptions {
  failAfterAdds?: number | null;
  videoRoom?: number;
  video?: boolean;
  broken?: boolean;
  grant?: boolean;
  estimate?: StorageEstimate | null;
}

export type MemorySolveStore = SolveStore & {
  failAfterAdds: (adds: number | null) => void;
  persistRequests: () => number;
};

export function memorySolveStore(options: MemoryOptions = {}): MemorySolveStore {
  const solves = new Map<number, SavedSolve>();
  const analysis = new Map<number, AnalysisRecord>();
  const videos = new Map<string, Blob>();
  let failAfter = options.failAfterAdds ?? null;
  let adds = 0;
  let requests = 0;
  let granted = false;
  const open = () => {
    if (options.broken) throw new DOMException("IndexedDB is not available", "UnknownError");
  };
  const videoBytes = () => [...videos.values()].reduce((sum, v) => sum + v.size, 0);

  return {
    videoProblem: options.video === false ? "this browser can't store video files." : null,
    load: async () => {
      open();
      return [...solves.values()].sort((a, b) => a.id - b.id);
    },
    add: async (solve, record) => {
      open();
      if (failAfter !== null && adds >= failAfter) throw new DOMException("write failed", "UnknownError");
      adds++;
      solves.set(solve.id, solve);
      analysis.set(record.id, record);
    },
    addAll: async (entries) => {
      open();
      if (failAfter !== null && adds + entries.length > failAfter)
        throw new DOMException("write failed", "UnknownError");
      adds += entries.length;
      for (const entry of entries) {
        solves.set(entry.solve.id, entry.solve);
        analysis.set(entry.analysis.id, entry.analysis);
      }
    },
    update: async (solve) => {
      open();
      solves.set(solve.id, solve);
    },
    updateAll: async (changed) => {
      open();
      for (const solve of changed) solves.set(solve.id, solve);
    },
    remove: async (id) => {
      open();
      solves.delete(id);
      analysis.delete(id);
    },
    loadAnalysis: async (id) => analysis.get(id) ?? null,
    saveAnalysis: async (record) => {
      open();
      if (solves.has(record.id)) analysis.set(record.id, record);
    },
    analyses: async () => {
      open();
      return [...analysis.values()].sort((a, b) => a.id - b.id);
    },
    saveVideo: async (id, video) => {
      if (
        options.videoRoom !== undefined &&
        videoBytes() - (videos.get(id)?.size ?? 0) + video.size > options.videoRoom
      )
        throw new DOMException("quota", "QuotaExceededError");
      videos.set(id, video);
    },
    loadVideo: async (id) => videos.get(id) ?? null,
    deleteVideo: async (id) => void videos.delete(id),
    estimate: async () => options.estimate ?? null,
    persisted: async () => granted,
    persist: async () => {
      requests++;
      granted = options.grant ?? true;
      return granted;
    },
    failAfterAdds: (n) => {
      failAfter = n;
      adds = 0;
    },
    persistRequests: () => requests,
  };
}
