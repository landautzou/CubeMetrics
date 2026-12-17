import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeStats, type Penalty, type Solve } from "../stats/stats";
import { initialTimer, step, view, type TimerEvent, type TimerState } from "../timer/timer";
import { scrambleToFacelets } from "../cube/cube";
import { CubeNet } from "../viz/CubeNet";
import { SolvePopup } from "../viz/SolvePopup";
import { SolveList } from "../viz/SolveList";
import { StatsPanel } from "../viz/StatsPanel";
import { TimeDisplay } from "../viz/TimeDisplay";
import { Topbar } from "../viz/Topbar";
import { exportCstimer } from "../export/cstimer";
import { formatDiff, formatSolve } from "./format";

export interface AppDeps {
  /** Milliseconds from a monotonic clock. */
  now: () => number;
  nextScramble: () => Promise<string>;
  storage: Pick<Storage, "getItem" | "setItem">;
  ding: () => void;
  download: (filename: string, text: string) => void;
}

export function App({ deps }: { deps: AppDeps }) {
  const [solves, setSolves] = useState<Solve[]>(() => loadSolves(deps.storage));
  const [scramble, setScramble] = useState<string | null>(null);
  const [timer, setTimer] = useState<TimerState>(initialTimer);
  const [inspection, setInspection] = useState(() => deps.storage.getItem(INSPECTION_KEY) === "on");
  const [, setFrame] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const inspectionRef = useRef(inspection);
  inspectionRef.current = inspection;

  const timerRef = useRef(timer);
  const scrambleRef = useRef(scramble);
  scrambleRef.current = scramble;

  useEffect(() => save(deps.storage, SOLVES_KEY, JSON.stringify(solves)), [solves, deps]);
  useEffect(() => save(deps.storage, INSPECTION_KEY, inspection ? "on" : "off"), [inspection, deps]);

  // Each request gets a number; only the latest may set the scramble, so a
  // retried scramble is not overwritten by a fetch that was still running.
  const scrambleRequest = useRef(0);
  const newScramble = useCallback(() => {
    const request = ++scrambleRequest.current;
    setScramble(null);
    void deps.nextScramble().then((next) => {
      if (request === scrambleRequest.current) setScramble(next);
    });
  }, [deps]);
  const retryScramble = (old: string) => {
    // A solve finished before its scramble arrived has none to retry.
    if (!old) return newScramble();
    scrambleRequest.current++;
    setScramble(old);
  };

  useEffect(newScramble, [newScramble]);

  const dispatch = useCallback(
    (event: TimerEvent) => {
      const out = step(timerRef.current, event, { inspection: inspectionRef.current });
      timerRef.current = out.state;
      setTimer(out.state);
      for (const effect of out.effects) {
        if (effect.type === "ding") deps.ding();
        if (effect.type === "finish") {
          const solve: Solve = {
            ms: effect.ms,
            penalty: effect.penalty,
            scramble: scrambleRef.current ?? "",
            date: Math.floor(Date.now() / 1000),
          };
          setSolves((prev) => [...prev, solve]);
          newScramble();
        }
      }
    },
    [newScramble, deps],
  );

  // While the timer is doing anything, tick so the countdown redraws and the ding fires.
  const active = timer.phase !== "idle";
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      dispatch({ type: "tick", at: deps.now() });
      setFrame((n) => n + 1);
    }, 30);
    return () => clearInterval(id);
  }, [active, dispatch, deps]);

  useEffect(() => {
    // Space starts and stops; Escape cancels before the start and stops a
    // running solve; any other key stops a running solve and does nothing else.
    const onKeyDown = (e: KeyboardEvent) => {
      // The solve popup only opens while the timer is idle; while it is open,
      // keys belong to it: Escape closes it and nothing starts the timer.
      if (selectedRef.current !== null) {
        if (e.code === "Space") e.preventDefault();
        if (e.code === "Escape") setSelected(null);
        return;
      }
      const solving = timerRef.current.phase === "solving";
      if (e.code === "Space" || solving) e.preventDefault();
      if (e.repeat) return;
      const type = e.code === "Space" ? "down" : e.code === "Escape" ? "escape" : "key";
      dispatch({ type, at: deps.now() });
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      if (selectedRef.current !== null) return;
      dispatch({ type: "up", at: deps.now() });
    };
    window.addEventListener("keydown", onKeyDown);
    // Space released in another window never reaches us; drop any hold.
    const onBlur = () => dispatch({ type: "blur", at: deps.now() });
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [dispatch, deps]);

  const setPenalty = (index: number, penalty: Penalty) =>
    setSolves((prev) => prev.map((s, i) => (i === index ? { ...s, penalty } : s)));
  const remove = (index: number) => {
    setSolves((prev) => prev.filter((_, i) => i !== index));
    setSelected(null);
  };
  const selectSolve = (index: number) => {
    if (timer.phase === "idle") setSelected(index);
  };

  // Renders run every 30ms while timing; only recompute when solves change.
  const stats = useMemo(() => computeStats(solves), [solves]);
  const shown = view(timer, deps.now());
  const last = stats.rows.at(-1);
  const previous = stats.rows.at(-2);
  const display = shown.text ?? (solves.length ? formatSolve(solves.at(-1)!) : "0.00");
  const diff =
    shown.text === null && last && previous && Number.isFinite(last.time) && Number.isFinite(previous.time)
      ? last.time - previous.time
      : null;

  return (
    <div className="app">
      <Topbar
        scramble={scramble}
        inspection={inspection}
        onInspection={setInspection}
        onExport={() => deps.download(exportFilename(new Date()), exportCstimer(solves))}
      />
      <aside className="stats" aria-label="Statistics">
        <StatsPanel stats={stats} />
        <SolveList solves={solves} stats={stats} selected={selected} onSelect={selectSolve} />
      </aside>
      <main className="timer-area">
        <div className="time-row">
          <TimeDisplay text={display} cue={shown.cue} />
          {diff !== null && (
            <span data-testid="diff" className={`diff ${diff < 0 ? "faster" : diff > 0 ? "slower" : "same"}`}>
              {formatDiff(diff)}
            </span>
          )}
        </div>
      </main>
      {selected !== null && solves[selected] && (
        <SolvePopup
          number={selected + 1}
          solve={solves[selected]}
          onPenalty={(p) => setPenalty(selected, p)}
          onDelete={() => remove(selected)}
          onRetry={() => {
            retryScramble(solves[selected]!.scramble);
            setSelected(null);
          }}
          onClose={() => setSelected(null)}
        />
      )}
      <div className="net-corner">{scramble && <CubeNet facelets={scrambleToFacelets(scramble)} />}</div>
    </div>
  );
}

/** cstimer names its exports cstimer_YYYYMMDD_HHMMSS.txt in local time. */
function exportFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `cstimer_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.txt`;
}

const SOLVES_KEY = "cubemetrics.solves";
const INSPECTION_KEY = "cubemetrics.inspection";

const PENALTIES: readonly unknown[] = ["OK", "+2", "DNF"] satisfies Penalty[];

function isSolve(value: unknown): value is Solve {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.ms === "number" &&
    Number.isFinite(v.ms) &&
    PENALTIES.includes(v.penalty) &&
    typeof v.scramble === "string" &&
    typeof v.date === "number"
  );
}

/** Storage can be full or blocked (private browsing); keep the session running either way. */
function save(storage: AppDeps["storage"], key: string, value: string) {
  try {
    storage.setItem(key, value);
  } catch {
    // nothing to do: the solves stay in memory for this session
  }
}

function loadSolves(storage: AppDeps["storage"]): Solve[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(SOLVES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isSolve) : [];
  } catch {
    return [];
  }
}
