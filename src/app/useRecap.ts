import { useEffect, useMemo, useState } from "react";
import type { Stats } from "../stats/stats";
import type { AnalysisRecord, CaseKey, SavedSolve, SolveStore } from "../storage/solveStore";
import { caseFor } from "../training/cases";
import type { Ways } from "../training/progress";
import { inPeriod, recapOf, type Period } from "../training/recap";
import { doneFor, wayFor } from "../training/ways";

export function useRecap(options: {
  store: SolveStore;
  solves: readonly SavedSolve[];
  stats: Stats;
  saved: number;
  ways: Ways;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  today: () => Date;
  notify: (text: string) => void;
}) {
  const { store, solves, stats, saved, ways, algorithms, today, notify } = options;
  const [period, setPeriod] = useState<Period | null>(null);
  const [history, setHistory] = useState<readonly AnalysisRecord[] | null>(null);
  const open = period !== null;
  useEffect(() => {
    if (!open) return;
    let live = true;
    store.analyses().then(
      (found) => live && setHistory(found),
      () => {
        if (!live) return;
        setHistory([]);
        notify("The analysis of your solves could not be read, so the recap uses their times only.");
      },
    );
    return () => {
      live = false;
    };
  }, [store, open, saved, notify]);

  const timed = useMemo(
    () => solves.map(({ id, date, penalty }, i) => ({ id, date, penalty, time: stats.rows[i]!.time })),
    [solves, stats],
  );
  const recap = useMemo(() => {
    if (period === null || history === null) return null;
    const known = new Map<CaseKey, string | null>();
    const movesFor = (key: CaseKey) => {
      if (!known.has(key)) {
        const one = caseFor(key);
        known.set(key, one ? wayFor(one, doneFor(key, history, ways)).one.moves : (algorithms?.get(key) ?? null));
      }
      return known.get(key)!;
    };
    return recapOf({ solves: timed, period, today: today(), bests: stats, history, movesFor });
  }, [period, history, timed, stats, ways, algorithms, today]);

  return {
    open,
    start: () => setPeriod("today"),
    close: () => setPeriod(null),
    page: period && {
      recap,
      period,
      today: inPeriod(timed, "today", today()).length,
      onPeriod: setPeriod,
    },
  };
}
