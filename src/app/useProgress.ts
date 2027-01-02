import { useMemo, useState } from "react";
import type { Stats } from "../stats/stats";
import type { SavedSolve, SolveStore } from "../storage/solveStore";
import { overTime, type Range } from "../training/overTime";
import { useHistory } from "./useHistory";

export function useProgress(options: {
  store: SolveStore;
  solves: readonly SavedSolve[];
  stats: Stats;
  saved: number;
  today: () => Date;
  notify: (text: string) => void;
}) {
  const { store, solves, stats, saved, today, notify } = options;
  const [range, setRange] = useState<Range | null>(null);
  const open = range !== null;
  const history = useHistory({ store, open, saved, notify, page: "progress page" });
  const progress = useMemo(() => {
    if (range === null || history === null) return null;
    const timed = solves.map(({ id, date }, i) => ({ id, date, time: stats.rows[i]!.time }));
    return overTime({ solves: timed, history, range, today: today() });
  }, [range, history, solves, stats, today]);
  return {
    open,
    start: () => setRange("all"),
    close: () => setRange(null),
    page: range && { progress, range, onRange: setRange },
  };
}
