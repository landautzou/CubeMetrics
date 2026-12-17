import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { computeStats, statTime, WINDOW, type Measures, type Penalty, type Solve } from "../stats/stats";
import { view } from "../timer/timer";
import { scrambleToFacelets } from "../cube/cube";
import { queryList, type SortKey } from "../stats/query";
import { exportCstimer } from "../parsing/cstimer";
import { csvFilename, exportCsv } from "../parsing/csv";
import { roundStatsText, type RoundKind } from "../parsing/roundStats";
import { DEFAULTS, SETTINGS_KEY, loadSettings, type Settings } from "../settings/settings";
import { CubeNet } from "../viz/CubeNet";
import { Menu, Topbar } from "../viz/Topbar";
import { StatsPanel } from "../viz/StatsPanel";
import { SolveList } from "../viz/SolveList";
import { TimeDisplay } from "../viz/TimeDisplay";
import { SolvePopup } from "../viz/SolvePopup";
import { RoundStatsDialog } from "../viz/RoundStatsDialog";
import { OptionDialog } from "../viz/OptionDialog";
import { formatAverage, formatDiff, formatSolve, type TimeFormat } from "../stats/format";
import { save } from "./persistence";
import { downEvent, keyOwner, typing } from "./keys";
import { useSolves } from "./useSolves";
import { useTimer } from "./useTimer";

export interface AppDeps {
  now: () => number;
  nextScramble: () => Promise<string>;
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">;
  speak: (text: string, voice: "male" | "female", volume: number) => void;
  download: (filename: string, text: string) => void;
  clipboard: (text: string) => Promise<void>;
  openUrl: (url: string) => void;
  confirm: (message: string) => boolean;
  toggleFullscreen: () => void;
  today: () => Date;
}

type Dialog =
  { type: "solve"; index: number } | { type: "stats"; kind: RoundKind; start: number } | { type: "option" } | null;

const TIMER_FONTS = ["lcd", "lcd2", "lcd3", "lcd4", "lcd5"];

export function App({ deps }: { deps: AppDeps }) {
  const { solves, add: addSolve, edit: editSolve, remove: removeSolve } = useSolves(deps.storage);
  const [settings, setSettings] = useState<Settings>(() => loadSettings(deps.storage));
  const [scramble, setScramble] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>(null);
  const [randomFont] = useState(() => TIMER_FONTS[Math.floor(Math.random() * TIMER_FONTS.length)]!);

  const scrambleRef = useRef(scramble);
  const openRef = useRef({ dialog, menu });
  useLayoutEffect(() => {
    scrambleRef.current = scramble;
    openRef.current = { dialog, menu };
  });

  useEffect(() => save(deps.storage, SETTINGS_KEY, JSON.stringify(settings)), [settings, deps]);

  useLayoutEffect(() => {
    document.documentElement.style.fontSize = `${2 * Number(settings.zoom)}vh`;
  }, [settings.zoom]);

  const scrambleRequest = useRef(0);
  const fetchScramble = useCallback(() => {
    const request = ++scrambleRequest.current;
    void deps.nextScramble().then((next) => {
      if (request === scrambleRequest.current) setScramble(next);
    });
  }, [deps]);
  const newScramble = useCallback(() => {
    setScramble(null);
    fetchScramble();
  }, [fetchScramble]);
  const retryScramble = (old: string) => {
    if (!old) return newScramble();
    scrambleRequest.current++;
    setScramble(old);
  };

  useEffect(fetchScramble, [fetchScramble]);

  const onFinish = useCallback(
    (ms: number, penalty: Penalty) => {
      addSolve({ ms, penalty, scramble: scrambleRef.current ?? "", date: Math.floor(Date.now() / 1000) });
      newScramble();
    },
    [addSolve, newScramble],
  );
  const { timer, currentPhase, dispatch } = useTimer(deps, settings, onFinish);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const { dialog, menu } = openRef.current;
      const owner = keyOwner({ dialog: dialog !== null, menu }, typing());
      if (owner === "overlay") {
        if (e.code === "Escape") {
          if (dialog) setDialog(null);
          else setMenu(false);
        }
        if (e.code === "Space" && !typing()) e.preventDefault();
        return;
      }
      if (owner === "text") {
        if (e.code === "Escape") setSearch(null);
        return;
      }
      if (e.code === "Space" || currentPhase() === "solving") e.preventDefault();
      if (e.repeat) return;
      dispatch(downEvent(e.code, e.key, deps.now()));
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typing()) return;
      e.preventDefault();
      const { dialog, menu } = openRef.current;
      if (keyOwner({ dialog: dialog !== null, menu }, false) === "timer") dispatch({ type: "up", at: deps.now() });
    };
    const onBlur = () => dispatch({ type: "blur", at: deps.now() });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [dispatch, currentPhase, deps]);

  const remove = (index: number) => {
    removeSolve(index);
    setDialog(null);
  };
  const claimTimer = useCallback(() => {
    const phase = currentPhase();
    if (phase === "solving") return false;
    if (phase !== "idle") dispatch({ type: "escape", at: deps.now() });
    return true;
  }, [dispatch, currentPhase, deps]);
  const openSolve = useCallback(
    (index: number) => {
      if (claimTimer()) setDialog({ type: "solve", index });
    },
    [claimTimer],
  );
  const toggleSort = useCallback((col: SortKey) => setSort((s) => (s === col ? null : col)), []);
  const copy = (text: string) => void deps.clipboard(text).catch(() => {});
  const exportAll = () => deps.download(exportFilename(new Date()), exportCstimer(solves));

  const format: TimeFormat = useMemo(
    () => ({ milli: settings.useMilli, format: settings.timeFormat }),
    [settings.useMilli, settings.timeFormat],
  );
  const statsOptions = useMemo(
    () => ({ trimBetter: settings.trimBetter, trimWorse: settings.trimWorse, milli: settings.useMilli }),
    [settings.trimBetter, settings.trimWorse, settings.useMilli],
  );
  const stats = useMemo(() => computeStats(solves, statsOptions), [solves, statsOptions]);
  const shown = view(timer, deps.now(), { update: settings.timeU, format });
  const order = useMemo(
    () => queryList(solves, stats.rows, search ?? "", sort, format),
    [solves, stats, search, sort, format],
  );
  const pbs = useMemo(() => personalBests(solves, settings.useMilli), [solves, settings.useMilli]);

  const openStats = (kind: keyof Measures, which: "current" | "best") => {
    const start = which === "current" ? solves.length - WINDOW[kind] : stats.bestAt[kind];
    if (stats[which][kind] !== null && start !== null && claimTimer()) setDialog({ type: "stats", kind, start });
  };
  const windowSolves = (d: { kind: RoundKind; start: number }) => solves.slice(d.start, d.start + WINDOW[d.kind]);

  const last = stats.rows.at(-1);
  const previous = stats.rows.at(-2);
  const display = shown.text ?? (solves.length ? formatSolve(solves.at(-1)!, format) : format.milli ? "0.000" : "0.00");
  const diff =
    shown.text === null &&
    settings.showDiff !== "n" &&
    last &&
    previous &&
    Number.isFinite(last.time) &&
    Number.isFinite(previous.time)
      ? last.time - previous.time
      : null;
  const hidden = settings.hideAll && timer.phase === "solving";
  const facelets = useMemo(() => netFacelets(scramble), [scramble]);
  const font = settings.font === "random" ? randomFont : settings.font;

  const vars = {
    "--font": settings.cFont,
    "--bg": settings.cBg,
    "--board": settings.cBoard,
    "--button": settings.cButton,
    "--link": settings.cLink,
    "--pb": settings.cPb,
    ...Object.fromEntries(settings.cTimer.map((c, i) => [`--t${i + 1}`, c])),
    "--timer-size": String(settings.timerSize),
    "--timer-font": font === "normal" ? "Arial" : font,
  } as CSSProperties;
  const hide: CSSProperties | undefined = hidden ? { visibility: "hidden" } : undefined;

  return (
    <div className="cm" style={vars} data-testid="app" onClick={() => setMenu(false)}>
      <Topbar
        scramble={scramble}
        settings={settings}
        style={hide}
        menuOpen={menu}
        onMenu={() => (menu ? setMenu(false) : claimTimer() && setMenu(true))}
      />
      {menu && (
        <Menu
          onExport={() => {
            setMenu(false);
            exportAll();
          }}
          onSettings={() => {
            setMenu(false);
            setDialog({ type: "option" });
          }}
        />
      )}
      <aside className="cm-stats cm-board" aria-label="Statistics" style={hide}>
        {settings.statSum && <StatsPanel stats={stats} format={format} onOpen={openStats} />}
        <div className="cm-summary">
          <div>
            solve: {solves.filter((s) => s.penalty !== "DNF").length}/{solves.length}
          </div>
          <div>mean: {formatAverage(stats.mean, format)}</div>
        </div>
        <SolveList
          solves={solves}
          rows={stats.rows}
          order={order}
          pbs={pbs}
          format={format}
          search={search}
          sort={sort}
          onSearch={setSearch}
          onSort={toggleSort}
          onOpen={openSolve}
        />
      </aside>
      <TimeDisplay
        text={display}
        cue={shown.cue}
        smallDecimals={settings.smallADP}
        diff={
          diff === null
            ? null
            : { text: `(${formatDiff(diff, format)})`, sign: Math.sign(diff), mode: settings.showDiff }
        }
        averages={
          settings.showAvg && !hidden
            ? (["ao5", "ao12"] as const)
                .filter((k) => stats.current[k] !== null)
                .map((k) => ({ kind: k, text: `${k}: ${formatAverage(stats.current[k], format)}` }))
            : []
        }
        inspectionIcon={settings.useIns !== "n" && settings.showIns}
        onAverage={(kind) => openStats(kind, "current")}
      />
      <div className="cm-net cm-board" style={hide}>
        {facelets && <CubeNet facelets={facelets} />}
      </div>

      {dialog && <div className="cm-gray" data-testid="overlay" onClick={() => setDialog(null)} />}
      {dialog?.type === "solve" && solves[dialog.index] && (
        <SolvePopup
          number={dialog.index + 1}
          solve={solves[dialog.index]!}
          format={format}
          onPenalty={(penalty: Penalty) => editSolve(dialog.index, { penalty })}
          onComment={(comment) => editSolve(dialog.index, { comment })}
          onDelete={() => remove(dialog.index)}
          onCopy={copy}
          onOpenUrl={deps.openUrl}
          onOneSolve={() => setDialog({ type: "stats", kind: "single", start: dialog.index })}
          onRetry={() => {
            retryScramble(solves[dialog.index]!.scramble);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "stats" && (
        <RoundStatsDialog
          text={roundStatsText(windowSolves(dialog), dialog.kind, {
            stats: statsOptions,
            format,
            printScr: settings.printScr,
            printComment: settings.printComment,
            printDate: settings.printDate,
            today: deps.today(),
          })}
          onCopy={copy}
          onExportCsv={() => deps.download(csvFilename(new Date()), exportCsv(windowSolves(dialog), format))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "option" && (
        <OptionDialog
          settings={settings}
          onChange={(patch) => setSettings((s) => ({ ...s, ...patch }))}
          onReset={() => deps.confirm("Reset all settings to default?") && setSettings(DEFAULTS)}
          onExport={exportAll}
          onFullscreen={deps.toggleFullscreen}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function netFacelets(scramble: string | null): string | null {
  if (!scramble) return null;
  try {
    return scrambleToFacelets(scramble);
  } catch {
    return null;
  }
}

function personalBests(solves: Solve[], milli: boolean): Set<number> {
  const out = new Set<number>();
  let best = Infinity;
  solves.forEach((s, i) => {
    const t = statTime(s, milli);
    if (t < best) {
      best = t;
      out.add(i);
    }
  });
  return out;
}

function exportFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `cstimer_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.txt`;
}
