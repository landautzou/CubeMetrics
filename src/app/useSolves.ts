import { useCallback, useEffect, useState } from "react";
import type { Solve } from "../stats/stats";
import type { Store } from "../platform/browser";
import { loadSolves, saveSolves } from "./savedData";

export function useSolves(storage: Store) {
  const [solves, setSolves] = useState<Solve[]>(() => loadSolves(storage));
  useEffect(() => saveSolves(storage, solves), [solves, storage]);

  const add = useCallback((solve: Solve) => setSolves((prev) => [...prev, solve]), []);
  const edit = useCallback(
    (index: number, patch: Partial<Solve>) =>
      setSolves((prev) => prev.map((s, i) => (i === index ? { ...s, ...patch } : s))),
    [],
  );
  const remove = useCallback((index: number) => setSolves((prev) => prev.filter((_, i) => i !== index)), []);

  return { solves, add, edit, remove };
}
