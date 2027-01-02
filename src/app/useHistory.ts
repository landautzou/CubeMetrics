import { useEffect, useState } from "react";
import type { AnalysisRecord, SolveStore } from "../storage/solveStore";

export function useHistory(options: {
  store: SolveStore;
  open: boolean;
  saved: number;
  notify: (text: string) => void;
  page: string;
}): readonly AnalysisRecord[] | null {
  const { store, open, saved, notify, page } = options;
  const [history, setHistory] = useState<readonly AnalysisRecord[] | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    store.analyses().then(
      (found) => live && setHistory(found),
      () => {
        if (!live) return;
        setHistory([]);
        notify(`The analysis of your solves could not be read, so the ${page} uses their times only.`);
      },
    );
    return () => {
      live = false;
    };
  }, [store, open, saved, notify, page]);
  return history;
}
