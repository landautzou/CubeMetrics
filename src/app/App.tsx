import { useCallback, useEffect, useRef, useState } from "react";
import { computeStats, type Measures, type Penalty, type Solve } from "../stats/stats";
import { initialTimer, step, view, type TimerEvent, type TimerState } from "../timer/timer";
import { scrambleToFacelets } from "../cube/cube";
import { CubeNet } from "./CubeNet";
import { exportCstimer } from "../export/cstimer";
import { formatAverage, formatDiff, formatSingle, formatSolve } from "./format";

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
  const inspectionRef = useRef(inspection);
  inspectionRef.current = inspection;

  const timerRef = useRef(timer);
  const scrambleRef = useRef(scramble);
  scrambleRef.current = scramble;

  useEffect(() => deps.storage.setItem(SOLVES_KEY, JSON.stringify(solves)), [solves, deps]);
  useEffect(() => deps.storage.setItem(INSPECTION_KEY, inspection ? "on" : "off"), [inspection, deps]);

  const newScramble = useCallback(() => {
    setScramble(null);
    void deps.nextScramble().then(setScramble);
  }, [deps]);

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
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      e.preventDefault();
      if (e.repeat) return;
      dispatch({ type: e.type === "keydown" ? "down" : "up", at: deps.now() });
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [dispatch, deps]);

  const setPenalty = (index: number, penalty: Penalty) =>
    setSolves((prev) => prev.map((s, i) => (i === index ? { ...s, penalty } : s)));
  const remove = (index: number) => {
    setSolves((prev) => prev.filter((_, i) => i !== index));
    setSelected(null);
  };

  const stats = computeStats(solves);
  const shown = view(timer, deps.now());
  const last = stats.rows.at(-1);
  const previous = stats.rows.at(-2);
  const diff =
    shown.text === null && last && previous && Number.isFinite(last.time) && Number.isFinite(previous.time)
      ? last.time - previous.time
      : null;

  return (
    <div className="app">
      <header className="scramble">{scramble ?? "generating scramble…"}</header>
      <section className="vs-best">
        <table data-testid="vs-best">
          <thead>
            <tr>
              <th />
              <th scope="col">current</th>
              <th scope="col">best</th>
            </tr>
          </thead>
          <tbody>
            {MEASURES.map(([key, label]) => (
              <tr key={key}>
                <th scope="row">{label}</th>
                <td>{key === "single" ? formatSingleOrDash(stats.current.single) : formatAverage(stats.current[key])}</td>
                <td>{key === "single" ? formatSingleOrDash(stats.best.single) : formatAverage(stats.best[key])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <main className="timer-area">
        <div className="time-row">
          <div className={`time cue-${shown.cue}`} data-testid="time">
            {shown.text ?? (solves.length ? formatSolve(solves.at(-1)!) : "0.00")}
          </div>
          {diff !== null && (
            <span data-testid="diff" className={`diff ${diff < 0 ? "faster" : diff > 0 ? "slower" : "same"}`}>
              {formatDiff(diff)}
            </span>
          )}
        </div>
        {shown.text === null && solves.length > 0 && (
          <SolveActions
            label="Last solve"
            onPenalty={(p) => setPenalty(solves.length - 1, p)}
            onDelete={() => remove(solves.length - 1)}
          />
        )}
        <div className="corner">
          <label className="inspection-toggle">
            <input type="checkbox" checked={inspection} onChange={(e) => setInspection(e.target.checked)} />
            Inspection
          </label>
          {scramble && <CubeNet facelets={scrambleToFacelets(scramble)} />}
        </div>
      </main>
      <aside className="solves">
        <div className="summary">
          <button
            type="button"
            className="export"
            onClick={() => deps.download(exportFilename(new Date()), exportCstimer(solves))}
          >
            Export
          </button>
          <div>
            solves: <span data-testid="count">{stats.count}</span>
          </div>
          <div>
            mean: <span data-testid="mean">{formatAverage(stats.mean)}</span>
          </div>
        </div>
        {selected !== null && solves[selected] && (
          <div className="solve-detail">
            <div>
              #{selected + 1}: {formatSolve(solves[selected])} <small>{solves[selected].scramble}</small>
            </div>
            <SolveActions
              label={`Solve ${selected + 1}`}
              onPenalty={(p) => setPenalty(selected, p)}
              onDelete={() => remove(selected)}
            />
            <button type="button" onClick={() => setSelected(null)}>
              Close
            </button>
          </div>
        )}
        <table className="solve-list-head">
          <thead>
            <tr>
              <th>#</th>
              <th>time</th>
              <th>ao5</th>
              <th>ao12</th>
            </tr>
          </thead>
        </table>
        <div className="solve-list-scroll">
        <table data-testid="solve-list">
          <tbody>
            {solves
              .map((solve, i) => (
                <tr key={i} onClick={() => setSelected(i)} className={selected === i ? "selected" : undefined}>
                  <td>{i + 1}</td>
                  <td>{formatSolve(solve)}</td>
                  <td>{formatAverage(stats.rows[i]!.ao5)}</td>
                  <td>{formatAverage(stats.rows[i]!.ao12)}</td>
                </tr>
              ))
              .reverse()}
          </tbody>
        </table>
        </div>
      </aside>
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

function loadSolves(storage: AppDeps["storage"]): Solve[] {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(SOLVES_KEY) ?? "[]");
    return Array.isArray(parsed) ? (parsed as Solve[]) : [];
  } catch {
    return [];
  }
}

const MEASURES: [keyof Measures, string][] = [
  ["single", "time"],
  ["mo3", "mo3"],
  ["ao5", "ao5"],
  ["ao12", "ao12"],
  ["ao100", "ao100"],
];

const formatSingleOrDash = (ms: number | null) => (ms === null ? "–" : formatSingle(ms));

function SolveActions(props: { label: string; onPenalty: (p: Penalty) => void; onDelete: () => void }) {
  return (
    <div role="group" aria-label={props.label} className="solve-actions">
      {(["OK", "+2", "DNF"] as const).map((p) => (
        <button key={p} type="button" onClick={() => props.onPenalty(p)}>
          {p}
        </button>
      ))}
      <button type="button" onClick={props.onDelete}>
        Delete
      </button>
    </div>
  );
}
