import { useCallback, useEffect, useRef, useState } from "react";
import type { Solve } from "../stats/stats";
import type { BackupSolve } from "../formats/backup";
import type { Platform } from "../platform/browser";
import { analysisFor, inOrder, openLibrary, removeSolve, type Library } from "../storage/library";
import type { SavedSolve, SolveStore } from "../storage/solveStore";
import type { Notify } from "./useNotices";

export function useLibrary(deps: Pick<Platform, "solveStore" | "storage">): Library | null {
  const [library, setLibrary] = useState<Library | null>(null);
  const opening = useRef<Promise<Library> | null>(null);
  useEffect(() => {
    let live = true;
    opening.current ??= openLibrary(deps.solveStore, deps.storage);
    void opening.current.then((opened) => live && setLibrary(opened));
    return () => {
      live = false;
    };
  }, [deps]);
  return library;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
const nextId = (solves: SavedSolve[]) => solves.reduce((max, s) => Math.max(max, s.id), 0) + 1;

export interface Timing {
  finishedAt: number;
  inspectionMs: number | null;
}

export function useSolves(store: SolveStore, initial: SavedSolve[], report: Notify) {
  const [solves, setSolves] = useState(initial);
  const current = useRef(initial);
  const commit = useCallback((next: SavedSolve[]) => {
    current.current = next;
    setSolves(next);
  }, []);
  const failed = useCallback(
    (what: string) => (error: unknown) => report(`${what}: ${reason(error)}`, { keep: true }),
    [report],
  );

  const add = useCallback(
    (solve: Solve, timing: Timing): SavedSolve => {
      const saved = { ...solve, id: nextId(current.current) };
      commit([...current.current, saved]);
      store
        .add(saved, analysisFor(saved, timing.finishedAt, timing.inspectionMs))
        .catch(failed("This time could not be saved"));
      return saved;
    },
    [store, commit, failed],
  );
  const addAll = useCallback(
    async (more: readonly BackupSolve[], asTheyWere: boolean): Promise<boolean> => {
      const first = nextId(current.current);
      const saved = more.map(({ solve }, i): SavedSolve =>
        asTheyWere ? solve : { ...solve, id: first + i, imported: true },
      );
      const added = new Set(saved.map(({ id }) => id));
      commit(inOrder([...current.current, ...saved]));
      try {
        await store.addAll(
          saved.map((solve, i) => {
            const analysis = more[i]!.analysis ?? analysisFor(solve, solve.date * 1000, null);
            return { solve, analysis: { ...analysis, id: solve.id } };
          }),
        );
        return true;
      } catch (error) {
        commit(current.current.filter(({ id }) => !added.has(id)));
        failed("The times could not be imported")(error);
        return false;
      }
    },
    [store, commit, failed],
  );
  const change = useCallback(
    (id: number, update: (solve: SavedSolve) => SavedSolve) => {
      const solve = current.current.find((s) => s.id === id);
      if (!solve) return;
      const changed = update(solve);
      commit(current.current.map((s) => (s.id === id ? changed : s)));
      store.update(changed).catch(failed("This change could not be saved"));
    },
    [store, commit, failed],
  );
  const remove = useCallback(
    (solve: SavedSolve) => {
      commit(current.current.filter((s) => s.id !== solve.id));
      removeSolve(store, solve).catch(failed("The solve could not be deleted from storage"));
    },
    [store, commit, failed],
  );
  const find = useCallback((id: number) => current.current.find((s) => s.id === id) ?? null, []);

  return { solves, add, addAll, change, remove, find };
}
