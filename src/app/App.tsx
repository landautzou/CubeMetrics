import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { computeStats, findRound, personalBests, roundAt, type Measure, type Penalty } from "../stats/stats";
import { view, type TimerEvent } from "../timer/timer";
import { scrambleToFacelets } from "../cube/cube";
import { queryList, type SortKey } from "../stats/query";
import { exportCstimer, importCstimer, notYetIn } from "../formats/cstimer";
import { cstimerFilename } from "../formats/filenames";
import { DEFAULTS, type Settings } from "../settings/settings";
import { CubeNet } from "../viz/CubeNet";
import { Topbar } from "../viz/Topbar";
import { Menu, type MenuGroup } from "../viz/Menu";
import { Credits } from "../viz/Credits";
import { StatsPanel } from "../viz/StatsPanel";
import { SolveList } from "../viz/SolveList";
import { TimeDisplay } from "../viz/TimeDisplay";
import { SolvePopup } from "../viz/SolvePopup";
import { OptionDialog } from "../viz/OptionDialog";
import { CameraPanel } from "../viz/CameraPanel";
import { Notices } from "../viz/Notices";
import { formatAverage, formatDiff, formatSolve, type TimeFormat } from "../stats/format";
import type { Platform } from "../platform/browser";
import { loadSettings, saveSettings } from "./savedData";
import { useLibrary, useSolves } from "./useSolves";
import { useNotices } from "./useNotices";
import { useSavedVideo } from "./useSavedVideo";
import { loadReadings, type Library } from "../storage/library";
import type { AnalysisRecord, SavedSolve, SolveStore } from "../storage/solveStore";

function startupNotices(library: Library, cameraOn: boolean): string[] {
  if (library.notices.length || !cameraOn || !library.store.videoProblem) return library.notices;
  return [`Video can't be saved: ${library.store.videoProblem} Solves aren't recorded; timing works as usual.`];
}
import { useTimer } from "./useTimer";
import { typingInTextBox, useGlobalKeys } from "./useGlobalKeys";
import { RoundDialog } from "./RoundDialog";
import { useCapture } from "./useCapture";
import { cameraView } from "./cameraView";
import { useAnalysis, type FrameWatcher } from "./useAnalysis";
import { useHandsFree } from "./useHandsFree";
import { penaltyFor } from "./endingPenalty";
import { startedRight } from "../analysis/scrambleMatch";
import { withScramble, withScrambleMark } from "./solveScramble";
import { ScrambleNote } from "../viz/ScrambleNote";
import { AnalysisSetup } from "../viz/AnalysisSetup";
import { CameraGuide } from "../viz/CameraGuide";
import { HandsSetup } from "../viz/HandsSetup";
import { Splits } from "../viz/Splits";

const counted = (n: number, what: string) => `${n.toLocaleString("en-US")} ${what}${n === 1 ? "" : "s"}`;
const TEACH_HANDS =
  "Hands-free timer: show it where your wrists rest first. Open ☰, then Camera, then Hands-free setup.";

interface Review {
  id: number;
  videoId: string | undefined;
  record: AnalysisRecord | null;
  history: AnalysisRecord[];
  video: string | null;
  readings: Blob | null;
}

function useReview(
  store: SolveStore,
  openVideo: Platform["openVideoFile"],
  solve: SavedSolve | undefined,
  notify: (text: string) => void,
  saved: number,
): Review | null {
  const [review, setReview] = useState<Review | null>(null);
  const id = solve?.id;
  const videoId = solve?.video?.id;
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    let release = () => {};
    Promise.all([
      store.loadAnalysis(id),
      store.analyses(),
      videoId ? store.loadVideo(videoId) : null,
      loadReadings(store, id),
    ]).then(
      ([record, history, blob, readings]) => {
        if (!live) return;
        const opened = blob && videoId ? openVideo(new File([blob], videoId, { type: blob.type })) : null;
        if (opened) release = opened.release;
        setReview({ id, videoId, record, history, video: opened?.url ?? null, readings });
      },
      () => {
        if (!live) return;
        setReview({ id, videoId, record: null, history: [], video: null, readings: null });
        notify("The solve's analysis could not be read.");
      },
    );
    return () => {
      live = false;
      release();
    };
  }, [store, openVideo, id, videoId, notify, saved]);
  if (!review || review.id !== id) return null;
  return review.videoId === videoId ? review : { ...review, video: null };
}

function useLatestAnalysis(store: SolveStore, id: number | undefined, saved: number): AnalysisRecord | null {
  const [latest, setLatest] = useState<AnalysisRecord | null>(null);
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    store.loadAnalysis(id).then(
      (record) => live && setLatest(record),
      () => live && setLatest(null),
    );
    return () => {
      live = false;
    };
  }, [store, id, saved]);
  return latest !== null && latest.id === id ? latest : null;
}

type Dialog =
  | { type: "solve"; index: number; step?: number }
  | { type: "stats"; measure: Measure; start: number }
  | { type: "option" }
  | { type: "analysis" }
  | { type: "guide" }
  | { type: "hands" }
  | { type: "credits" }
  | null;

export function App({ deps }: { deps: Platform }) {
  const library = useLibrary(deps);
  if (!library) return <div className="cm-loading">Loading your times…</div>;
  return <Timer deps={deps} library={library} />;
}

function Timer({ deps, library }: { deps: Platform; library: Library }) {
  const [settings, setSettings] = useState<Settings>(() => loadSettings(deps.storage));
  const notices = useNotices(startupNotices(library, settings.camera));
  const { notify } = notices;
  const { store } = library;
  const {
    solves,
    add: addSolve,
    change: changeSolve,
    addAll: addSolves,
    remove: removeSolve,
    find: findSolve,
  } = useSolves(store, library.solves, notify);
  const [scramble, setScramble] = useState<string | null>(null);
  const [nextUp, setNextUp] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [menu, setMenu] = useState(false);
  const [menuGroup, setMenuGroup] = useState<string | null>("camera");
  const [search, setSearch] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>(null);

  const scrambleRef = useRef(scramble);
  useLayoutEffect(() => {
    scrambleRef.current = scramble;
  });

  useEffect(() => saveSettings(deps.storage, settings), [settings, deps]);

  useLayoutEffect(() => {
    document.documentElement.style.fontSize = `${2 * Number(settings.zoom)}vh`;
  }, [settings.zoom]);

  const scrambleRequest = useRef(0);
  const upcoming = useRef<Promise<string> | null>(null);
  const fetchScramble = useCallback(() => {
    const request = ++scrambleRequest.current;
    const wanted = upcoming.current ?? deps.nextScramble();
    upcoming.current = null;
    void wanted.then((next) => {
      if (request === scrambleRequest.current) setScramble(next);
      upcoming.current ??= deps.nextScramble();
      void upcoming.current.then(setNextUp);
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

  const format: TimeFormat = useMemo(
    () => ({ milli: settings.useMilli, format: settings.timeFormat }),
    [settings.useMilli, settings.timeFormat],
  );
  const camera = useCapture(deps);
  const video = useSavedVideo({
    deps,
    store,
    camera,
    capGb: settings.videoCapGb,
    solves,
    findSolve,
    changeSolve,
    notify,
  });
  const stream =
    camera.capture.status === "accepted" && camera.capture.source.kind === "camera"
      ? camera.capture.source.stream
      : null;
  const watcherRef = useRef<FrameWatcher | null>(null);
  const analysis = useAnalysis({
    analysis: deps.analysis,
    store,
    stream,
    watcherRef,
    setupOpen: dialog?.type === "analysis" || dialog?.type === "guide",
    scramble,
    checkScramble: settings.scrCheck,
    notify,
    onFault: (fault) => {
      const solve = findSolve(fault.id);
      if (!solve || solve.penalty !== fault.was) return;
      const { penalty, text } = penaltyFor(fault, formatSolve(solve, format));
      if (penalty !== solve.penalty) changeSolve(solve.id, (s) => ({ ...s, penalty }));
      if (text) notify(text);
    },
    onAnalysed: (record) => {
      const solve = findSolve(record.id);
      const right = startedRight(record);
      if (!solve || solve.firstScramble !== undefined || right === null || right !== (solve.wrongScramble === true))
        return;
      changeSolve(solve.id, (s) => withScrambleMark(s, !right));
    },
  });
  const { finishFootage } = video;
  const { stop: stopAnalysis, startedFrom } = analysis;
  const onFinish = useCallback(
    (ms: number, penalty: Penalty, inspectionMs: number | null, stoppedAt: number) => {
      const finishedAt = deps.today().getTime();
      const { made, wrong } = startedFrom();
      const solve = addSolve(
        {
          ms,
          penalty,
          scramble: made ?? scrambleRef.current ?? "",
          date: Math.floor(finishedAt / 1000),
          ...(wrong ? { wrongScramble: true as const } : {}),
        },
        { finishedAt, inspectionMs },
      );
      finishFootage(solve.id);
      stopAnalysis(solve, { finishedAt, inspectionMs, stoppedAt });
      newScramble();
    },
    [addSolve, finishFootage, stopAnalysis, startedFrom, newScramble, deps],
  );
  const { timer, currentPhase, dispatch } = useTimer(deps, settings, onFinish);
  const hands = useHandsFree({
    watcherRef,
    smallPicture: deps.analysis?.smallPicture,
    storage: deps.storage,
    stream: analysis.setup.canCheck ? stream : null,
    on: settings.handsFree,
    setupOpen: dialog?.type === "hands",
    blocked: () => dialog !== null || menu || document.hidden || typingInTextBox(),
    currentPhase,
    dispatch,
    notify,
  });
  const { release: releaseHands, stopLesson } = hands;
  const byKey = useCallback(
    (event: TimerEvent) => {
      if (event.type !== "up" && (event.type !== "key" || currentPhase() === "solving")) releaseHands();
      dispatch(event);
    },
    [dispatch, currentPhase, releaseHands],
  );
  const { startFootage, cancelFootage, discardFootage } = video;
  const leftIdle = timer.phase !== "idle";
  useEffect(() => {
    if (leftIdle) startFootage();
    else cancelFootage();
  }, [leftIdle, startFootage, cancelFootage]);
  const { arm: armAnalysis, started: startedAnalysis, cancel: cancelAnalysis } = analysis;
  useEffect(() => {
    if (leftIdle) armAnalysis(scrambleRef.current);
    else cancelAnalysis();
  }, [leftIdle, armAnalysis, cancelAnalysis]);
  const solving = timer.phase === "solving";
  useEffect(() => {
    if (!solving) return;
    discardFootage();
    startedAnalysis();
  }, [solving, discardFootage, startedAnalysis]);
  const startCamera = camera.camera;
  const cameraAtLoad = useRef(settings.camera);
  useEffect(() => {
    if (cameraAtLoad.current) startCamera();
  }, [startCamera]);
  const cameraOn = camera.capture.status !== "closed" && camera.source?.kind !== "file";
  const cameraPanel = cameraView(camera.capture);
  const upload = useRef<HTMLInputElement>(null);
  const importFile = useRef<HTMLInputElement>(null);

  const closeDialog = () => {
    stopLesson();
    setDialog(null);
  };

  useGlobalKeys({
    open: { dialog: dialog !== null, menu },
    closeOverlay: () => (dialog ? closeDialog() : setMenu(false)),
    clearSearch: () => setSearch(null),
    dispatch: byKey,
    currentPhase,
    now: deps.now,
  });

  const remove = (index: number) => {
    const solve = solves[index];
    if (!solve) return;
    const question = solve.video
      ? "Delete this solve and its saved video? This can't be undone."
      : "Delete this solve?";
    if (!deps.confirm(question)) return;
    video.forgetSolve(solve.id);
    removeSolve(solve);
    setDialog(null);
  };
  const claimTimer = useCallback(() => {
    const phase = currentPhase();
    if (phase === "solving") return false;
    if (phase !== "idle") byKey({ type: "escape", at: deps.now() });
    if (currentPhase() !== "idle") byKey({ type: "escape", at: deps.now() });
    return true;
  }, [byKey, currentPhase, deps]);
  const openSolve = useCallback(
    (index: number, step?: number) => {
      if (claimTimer()) setDialog({ type: "solve", index, ...(step === undefined ? {} : { step }) });
    },
    [claimTimer],
  );
  const openGuide = () => {
    if (!claimTimer()) return;
    if (analysis.setup.problem === null && analysis.setup.timing === null) analysis.setup.onTime();
    setDialog({ type: "guide" });
  };
  const toggleSort = useCallback((col: SortKey) => setSort((s) => (s === col ? null : col)), []);
  const copy = (text: string) => void deps.clipboard(text).catch(() => {});
  const importAll = async (file: File) => {
    const read = importCstimer(await file.text().catch(() => ""));
    if (!read) return notify(`${file.name} is not a cstimer export. In cstimer, use Export, then Export to file.`);
    const fresh = notYetIn(solves, read.solves);
    const known = read.solves.length - fresh.length;
    const left = [
      known > 0 ? `${counted(known, "solve")} already in your list.` : "",
      read.otherPuzzles > 0 ? `${counted(read.otherPuzzles, "session")} of other puzzles left out.` : "",
      read.unreadable > 0 ? `${counted(read.unreadable, "solve")} could not be read.` : "",
    ].filter(Boolean);
    if (fresh.length === 0) return notify(["Nothing new to import.", ...left].join(" "));
    if (!deps.confirm([`Add ${counted(fresh.length, "solve")} from ${file.name}?`, ...left].join(" "))) return;
    setDialog(null);
    if (await addSolves(fresh)) notify(`${counted(fresh.length, "solve")} imported.`);
  };
  const exportAll = () => deps.download(cstimerFilename(deps.today()), exportCstimer(solves));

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
  const pbs = useMemo(() => personalBests(stats), [stats]);
  const review = useReview(
    store,
    deps.openVideoFile,
    dialog?.type === "solve" ? solves[dialog.index] : undefined,
    notify,
    analysis.saved,
  );

  const latest = useLatestAnalysis(store, solves.at(-1)?.id, analysis.saved);

  const openStats = (measure: Measure, which: "current" | "best") => {
    const round = findRound(stats, measure, which);
    if (round && claimTimer()) setDialog({ type: "stats", measure, start: round.start });
  };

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
  const landed = timer.phase === "solving" && timer.pausedAt !== undefined;
  const cleared = settings.clearScreen && (timer.phase === "holding" || (solving && !landed));
  const shownScramble = landed ? (nextUp ?? scramble) : scramble;
  const facelets = useMemo(() => netFacelets(shownScramble), [shownScramble]);

  const menuGroups: MenuGroup[] = [
    {
      id: "camera",
      name: "Camera",
      icon: "camera",
      items: [
        {
          icon: "power",
          name: cameraOn ? "Camera is on" : "Camera is off",
          state: cameraOn ? "Turn off" : "Turn on",
          onPick: () => {
            setSettings((s) => ({ ...s, camera: !cameraOn }));
            if (cameraOn) camera.close();
            else camera.camera();
          },
        },
        { icon: "aim", name: "Set up camera", onPick: openGuide },
        { icon: "hands", name: "Hands-free setup", onPick: () => setDialog({ type: "hands" }) },
        { icon: "graph", name: "Solve analysis", onPick: () => setDialog({ type: "analysis" }) },
        { icon: "film", name: "Upload video", onPick: () => upload.current?.click() },
      ],
    },
    {
      id: "data",
      name: "Your data",
      icon: "data",
      items: [
        { icon: "import", name: "Import", onPick: () => importFile.current?.click() },
        { icon: "export", name: "Export", onPick: exportAll },
      ],
    },
    {
      id: "help",
      name: "Help",
      icon: "help",
      items: [{ icon: "book", name: "Credits", onPick: () => setDialog({ type: "credits" }) }],
    },
  ];

  const vars = {
    "--timer-size": String(settings.timerSize),
  } as CSSProperties;
  const scrambleNote = solving ? null : analysis.scrambleNote;
  const hide: CSSProperties | undefined = cleared ? { visibility: "hidden", opacity: 0 } : undefined;

  return (
    <div className={cleared ? "cm cm-cleared" : "cm"} style={vars} data-testid="app" onClick={() => setMenu(false)}>
      <Topbar
        scramble={shownScramble}
        settings={settings}
        note={scrambleNote}
        style={hide}
        menuOpen={menu}
        onMenu={() => (menu ? setMenu(false) : claimTimer() && setMenu(true))}
      />
      {scrambleNote && <ScrambleNote note={scrambleNote} />}
      {menu && (
        <Menu
          groups={menuGroups}
          open={menuGroup}
          onOpen={setMenuGroup}
          onPicked={() => setMenu(false)}
          onSettings={() => setDialog({ type: "option" })}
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
      <input
        ref={upload}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) camera.file(file);
        }}
      />
      <input
        ref={importFile}
        type="file"
        accept=".txt,.json,text/plain,application/json"
        aria-label="cstimer file"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void importAll(file);
        }}
      />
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
          settings.showAvg
            ? (["ao5", "ao12"] as const)
                .filter((k) => stats.current[k] !== null)
                .map((k) => ({ kind: k, time: formatAverage(stats.current[k], format) }))
            : []
        }
        inspectionIcon={settings.useIns !== "n" && settings.showIns}
        onAverage={(kind) => openStats(kind, "current")}
        averagesStyle={hide}
        roomBelow={cameraPanel !== null || latest !== null}
      >
        {latest && (timer.phase === "idle" || cleared) && (
          <Splits
            record={latest}
            algorithms={analysis.algorithms}
            style={hide}
            onOpen={(step) => openSolve(solves.length - 1, step)}
          />
        )}
        {solves.length === 0 &&
          timer.phase === "idle" &&
          deps.analysis?.problem === null &&
          !analysis.setup.learned && (
            <button
              type="button"
              className="cm-linkbtn cm-first"
              onClick={(e) => {
                e.currentTarget.blur();
                openGuide();
              }}
            >
              New here? Set up the camera
            </button>
          )}
      </TimeDisplay>
      <div className="cm-net cm-board" style={hide}>
        {cameraPanel && (
          <CameraPanel
            video={camera.source}
            view={cameraPanel}
            footage={video.choice}
            recalibrate={
              camera.source?.kind === "camera"
                ? {
                    ready: analysis.setup.canCheck && analysis.setup.check !== "looking",
                    onClick: () => {
                      setDialog({ type: "analysis" });
                      analysis.setup.onCheck();
                    },
                  }
                : null
            }
            onFrame={camera.frame}
            onUnplayable={camera.unplayable}
          />
        )}
        {facelets && <CubeNet facelets={facelets} />}
      </div>

      <Notices notices={notices.shown} style={hide} onDismiss={notices.dismiss} />
      {dialog && <div className="cm-gray" data-testid="overlay" onClick={closeDialog} />}
      {dialog?.type === "solve" && solves[dialog.index] && review && (
        <SolvePopup
          number={dialog.index + 1}
          solve={solves[dialog.index]!}
          video={video.popup(solves[dialog.index]!, dialog.index + 1, () => setDialog(null))}
          review={{
            ...review,
            algorithms: analysis.algorithms,
            showReplay: deps.showReplay,
            tps: settings.betterTps,
            onTps: (betterTps) => setSettings((s) => ({ ...s, betterTps })),
            onReadings: review.readings
              ? () => deps.download(`cubemetrics_solve${dialog.index + 1}_readings.json`, review.readings!)
              : null,
          }}
          format={format}
          {...(dialog.step === undefined ? {} : { opensOn: dialog.step })}
          onPenalty={(penalty: Penalty) => changeSolve(solves[dialog.index]!.id, (s) => ({ ...s, penalty }))}
          onComment={(comment) => changeSolve(solves[dialog.index]!.id, (s) => ({ ...s, comment }))}
          onScramble={(scramble) => changeSolve(solves[dialog.index]!.id, (s) => withScramble(s, scramble))}
          onDelete={() => remove(dialog.index)}
          onCopy={copy}
          onOpenUrl={deps.openUrl}
          onRetry={() => {
            retryScramble(solves[dialog.index]!.scramble);
            setDialog(null);
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "stats" && (
        <RoundDialog
          round={roundAt(stats, dialog.measure, dialog.start)}
          settings={settings}
          format={format}
          deps={deps}
          onCopy={copy}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "analysis" && <AnalysisSetup {...analysis.setup} onClose={() => setDialog(null)} />}
      {dialog?.type === "guide" && (
        <CameraGuide
          {...analysis.setup}
          stream={stream}
          camera={cameraPanel}
          onCamera={() => {
            setSettings((s) => ({ ...s, camera: true }));
            camera.camera();
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "hands" && (
        <HandsSetup
          {...hands.setup}
          onTurnOn={settings.handsFree ? null : () => setSettings((s) => ({ ...s, handsFree: true }))}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === "credits" && <Credits onClose={closeDialog} />}
      {dialog?.type === "option" && (
        <OptionDialog
          settings={settings}
          storage={video.storageInfo}
          onChange={(patch) => {
            setSettings((s) => ({ ...s, ...patch }));
            if (patch.handsFree && !hands.taught) notify(TEACH_HANDS);
          }}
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
