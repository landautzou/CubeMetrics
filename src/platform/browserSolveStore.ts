import { parseAnalysis, type SavedSolve, type SolveStore, type StorageEstimate } from "../storage/solveStore";
import { opfsVideoFiles, videoFilesProblem } from "./videoFiles";

const DATABASE = "cubemetrics";
const SOLVES = "solves";
const ANALYSIS = "analysis";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB is not available"));
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(SOLVES, { keyPath: "id" });
      request.result.createObjectStore(ANALYSIS, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("the database is held by another tab"));
  });
}

function transact<T>(
  database: IDBDatabase,
  stores: string[],
  mode: IDBTransactionMode,
  work: (transaction: IDBTransaction) => IDBRequest<T> | void,
): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(stores, mode);
    const request = work(transaction);
    transaction.oncomplete = () => resolve(request ? request.result : undefined);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error ?? new DOMException("the write was aborted", "AbortError"));
  });
}

async function estimate(): Promise<StorageEstimate | null> {
  const { usage, quota } = (await navigator.storage?.estimate?.()) ?? {};
  return typeof usage === "number" && typeof quota === "number" ? { usage, quota } : null;
}

export function browserSolveStore(): SolveStore {
  let database: Promise<IDBDatabase> | null = null;
  const open = () => (database ??= openDatabase());
  const run = async <T>(
    stores: string[],
    mode: IDBTransactionMode,
    work: (transaction: IDBTransaction) => IDBRequest<T> | void,
  ) => transact(await open(), stores, mode, work);
  const videos = opfsVideoFiles();

  return {
    videoProblem: videoFilesProblem(),
    load: async () => (await run([SOLVES], "readonly", (t) => t.objectStore(SOLVES).getAll())) as SavedSolve[],
    add: async (solve, analysis) => {
      await run([SOLVES, ANALYSIS], "readwrite", (t) => {
        t.objectStore(SOLVES).put(solve);
        t.objectStore(ANALYSIS).put(analysis);
      });
    },
    addAll: async (entries) => {
      await run([SOLVES, ANALYSIS], "readwrite", (t) => {
        for (const { solve, analysis } of entries) {
          t.objectStore(SOLVES).put(solve);
          t.objectStore(ANALYSIS).put(analysis);
        }
      });
    },
    update: async (solve) => {
      await run([SOLVES], "readwrite", (t) => void t.objectStore(SOLVES).put(solve));
    },
    updateAll: async (solves) => {
      await run([SOLVES], "readwrite", (t) => {
        for (const solve of solves) t.objectStore(SOLVES).put(solve);
      });
    },
    remove: async (id) => {
      await run([SOLVES, ANALYSIS], "readwrite", (t) => {
        t.objectStore(SOLVES).delete(id);
        t.objectStore(ANALYSIS).delete(id);
      });
    },
    loadAnalysis: async (id) =>
      parseAnalysis(await run([ANALYSIS], "readonly", (t) => t.objectStore(ANALYSIS).get(id))),
    saveAnalysis: async (record) => {
      await run([SOLVES, ANALYSIS], "readwrite", (t) => {
        const solve = t.objectStore(SOLVES).getKey(record.id);
        solve.onsuccess = () => {
          if (solve.result !== undefined) t.objectStore(ANALYSIS).put(record);
        };
      });
    },
    analyses: async () => {
      const saved = await run([ANALYSIS], "readonly", (t) => t.objectStore(ANALYSIS).getAll());
      return (saved ?? []).flatMap((r) => parseAnalysis(r) ?? []);
    },
    saveVideo: videos.save,
    loadVideo: videos.load,
    deleteVideo: videos.remove,
    estimate,
    persisted: async () => (await navigator.storage?.persisted?.()) ?? false,
    persist: async () => (await navigator.storage?.persist?.()) ?? false,
  };
}
