import { useCallback, useEffect, useState } from "react";
import type { Solve } from "../stats/stats";
import { loadSolves, save, SOLVES_KEY, type Store } from "./persistence";

/** The saved solves, kept in storage on every change. */
export function useSolves(storage: Store) {
  const [solves, setSolves] = useState<Solve[]>(() => loadSolves(storage));
  useEffect(() => save(storage, SOLVES_KEY, JSON.stringify(solves)), [solves, storage]);

  const add = useCallback((solve: Solve) => setSolves((prev) => [...prev, solve]), []);
  const edit = useCallback(
    (index: number, patch: Partial<Solve>) =>
      setSolves((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s))),
    [],
  );
  const remove = useCallback((index: number) => setSolves((prev) => prev.filter((_, i) => i !== index)), []);

  return { solves, add, edit, remove };
}
