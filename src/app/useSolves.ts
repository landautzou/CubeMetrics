import { useCallback, useEffect, useRef, useState } from "react";
import type { Solve } from "../stats/stats";
import type { BackupSolve } from "../formats/backup";
import type { Platform } from "../platform/browser";
import { analysisFor, inOrder, openLibrary, removeSolve, type Library } from "../storage/library";
import type { SavedSolve, SolveStore } from "../storage/solveStore";
import { contentOf, printOf } from "../sync/content";
import type { Changes } from "../sync/solves";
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
  const changeAll = useCallback(
    (which: (solve: SavedSolve) => boolean, update: (solve: SavedSolve) => SavedSolve) => {
      const changed = new Map(current.current.filter(which).map((solve) => [solve.id, update(solve)]));
      commit(current.current.map((solve) => changed.get(solve.id) ?? solve));
      store.updateAll([...changed.values()]).catch(failed("This change could not be saved"));
    },
    [store, commit, failed],
  );
  const remove = useCallback(
    (gone: readonly SavedSolve[]) => {
      const ids = new Set(gone.map(({ id }) => id));
      commit(current.current.filter(({ id }) => !ids.has(id)));
      const all = async () => {
        for (const solve of gone) await removeSolve(store, solve);
      };
      all().catch(failed("The solve could not be deleted from storage"));
    },
    [store, commit, failed],
  );
  const take = useCallback(
    async ({ add: more, update, remove: gone }: Changes) => {
      const stored = await store.load();
      const first = Math.max(nextId(current.current), nextId(stored));
      const added = more.map(({ solve, analysis }, i) => {
        const saved: SavedSolve = { ...solve, id: first + i, imported: true };
        const record = analysis ?? analysisFor(saved, saved.date * 1000, null);
        return { solve: saved, analysis: { ...record, id: saved.id } };
      });
      const unchanged = update.filter(({ was }) => {
        const now = current.current.find(({ id }) => id === was.id);
        return !now || printOf(contentOf(now)) === printOf(contentOf(was));
      });
      const changed = new Map(unchanged.map(({ solve }) => [solve.id, solve]));
      const removed = new Set(gone.map(({ id }) => id));
      const withVideos = ({ video: _video, ...solve }: SavedSolve, { video }: SavedSolve): SavedSolve =>
        video ? { ...solve, video } : solve;
      commit(
        inOrder([
          ...current.current
            .filter(({ id }) => !removed.has(id))
            .map((now) => (changed.has(now.id) ? withVideos(changed.get(now.id)!, now) : now)),
          ...added.map(({ solve }) => solve),
        ]),
      );
      const now = new Map(current.current.map((solve) => [solve.id, solve]));
      try {
        if (added.length > 0) await store.addAll(added);
      } catch (error) {
        const lost = new Set(added.map(({ solve }) => solve.id));
        commit(current.current.filter(({ id }) => !lost.has(id)));
        throw error;
      }
      for (const { solve, analysis } of unchanged) {
        await store.update(now.get(solve.id) ?? solve);
        if (analysis) await store.saveAnalysis(analysis);
      }
      for (const solve of gone) await removeSolve(store, solve);
    },
    [store, commit],
  );
  const find = useCallback((id: number) => current.current.find((s) => s.id === id) ?? null, []);

  return { solves, add, addAll, change, changeAll, remove, take, find };
}
