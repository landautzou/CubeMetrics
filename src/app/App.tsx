import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type Dispatch,
  type SetStateAction,
} from "react";
import { computeStats, findRound, personalBests, roundAt, type Measure, type Penalty } from "../stats/stats";
import { MAIN, inSession, sessionName, sessionOf, sessionsIn, withSession } from "../stats/sessions";
import { view, type TimerEvent } from "../timer/timer";
import { scrambleToFacelets } from "../cube/cube";
import { queryList, type SortKey } from "../stats/query";
import { DEFAULTS, type Settings } from "../settings/settings";
import { CubeNet } from "../viz/CubeNet";
import { Topbar } from "../viz/Topbar";
import { Menu, type MenuEntry } from "../viz/Menu";
import { Credits } from "../viz/Credits";
import { SessionPicker, Sessions } from "../viz/Sessions";
import { Account } from "../viz/Account";
import { StatsPanel } from "../viz/StatsPanel";
import { SolveList } from "../viz/SolveList";
import { TimeDisplay } from "../viz/TimeDisplay";
import { SolvePopup } from "../viz/SolvePopup";
import { OptionDialog } from "../viz/OptionDialog";
import { CameraPanel } from "../viz/CameraPanel";
import { Notices } from "../viz/Notices";
import { formatAverage, formatDiff, formatSingle, formatSolve, type TimeFormat } from "../stats/format";
import type { Platform } from "../platform/browser";
import { loadSession, loadSettings, saveSession, saveSettings } from "./savedData";
import { useOwnLook, usePaint, useScene } from "./useLook";
import { useTransfer } from "./useTransfer";
import { useAccount } from "./useAccount";
import { useLibrary, useSolves } from "./useSolves";
import { useScrambles } from "./useScrambles";
import { useNotices } from "./useNotices";
import { useSavedVideo } from "./useSavedVideo";
import { loadReadings, type Library } from "../storage/library";
import type { AnalysisRecord, SavedSolve, SolveStore } from "../storage/solveStore";
import type { Changes } from "../sync/solves";

function startupNotices(library: Library, cameraOn: boolean): string[] {
  if (library.notices.length || !cameraOn || !library.store.videoProblem) return library.notices;
  return [`Video can't be saved: ${library.store.videoProblem} Solves aren't recorded; timing works as usual.`];
}
import { useTimer } from "./useTimer";
import { typingInTextBox, useGlobalKeys } from "./useGlobalKeys";
import { RoundDialog } from "./RoundDialog";
import { cameraOf } from "../video/cameras";
import { PHONE } from "../video/phone";
import { useCameraList, useCameras } from "./useCameras";
import { useCapture } from "./useCapture";
import { usePhone } from "./usePhone";
import { cameraView } from "./cameraView";
import { useAnalysis, type FrameWatcher } from "./useAnalysis";
import { useHandsFree } from "./useHandsFree";
import { useTraining } from "./useTraining";
import { useRecap } from "./useRecap";
import { useProgress } from "./useProgress";
import { penaltyFor } from "./endingPenalty";
import { startedRight } from "../analysis/scrambleMatch";
import { withScramble, withScrambleMark } from "./solveScramble";
import { ScrambleNote, renamed } from "../viz/ScrambleNote";
import { CaseBoard, CaseList, PracticeRail } from "../viz/CaseList";
import { TrainPanel } from "../viz/Trainer";
import { PracticeTimes } from "../viz/PracticeTimes";
import { turnedOver } from "../training/cases";
import { meanMs } from "../training/attempt";
import { movesNeeded } from "../training/ways";
import type { Drill } from "../training/recap";
import { AnalysisSetup } from "../viz/AnalysisSetup";
import { CameraGuide } from "../viz/CameraGuide";
import { HandsSetup } from "../viz/HandsSetup";
import { Splits } from "../viz/Splits";
import { Recap } from "../viz/Recap";
import { Progress } from "../viz/Progress";

const neverChanges = () => () => {};
const PRACTICE_SHOWS = { slowest: "all", PLL: "PLL", OLL: "OLL", F2L: "F2L", cross: "Cross" } as const;
const PHONE_UNREACHABLE =
  "Your phone was found, but its picture did not arrive, so the default camera is on. Put both on the same Wi-Fi, then open ☰, then Camera, then Set up camera, then Use your phone. Some school and work networks don't let two devices talk to each other.";
const TEACH_HANDS =
  "Hands-free timer: show it where your wrists rest first. Open ☰, then Camera, then Set up camera, then Hands-free.";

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

interface Latest {
  record: AnalysisRecord;
  history: readonly AnalysisRecord[];
}

function useLatestAnalysis(store: SolveStore, id: number | undefined, saved: number): Latest | null {
  const [latest, setLatest] = useState<Latest | null>(null);
  useEffect(() => {
    if (id === undefined) return;
    let live = true;
    const load = async () => {
      const record = await store.loadAnalysis(id);
      return record && { record, history: record.steps.length > 0 ? await store.analyses() : [] };
    };
    load().then(
      (found) => live && setLatest(found),
      () => live && setLatest(null),
    );
    return () => {
      live = false;
    };
  }, [store, id, saved]);
  return latest !== null && latest.record.id === id ? latest : null;
}

type Dialog =
  | { type: "solve"; id: number; step?: number }
  | { type: "stats"; measure: Measure; start: number }
  | { type: "option" }
  | { type: "analysis" }
  | { type: "guide" }
  | { type: "hands" }
  | { type: "credits" }
  | { type: "account" }
  | { type: "sessions" }
  | { type: "cases" }
  | { type: "tries" }
  | null;

export function App({ deps }: { deps: Platform }) {
  const library = useLibrary(deps);
  const [settings, setSettings] = useState<Settings>(() => loadSettings(deps.storage));
  if (!library) return <Loading deps={deps} settings={settings} />;
  return <Timer deps={deps} library={library} settings={settings} setSettings={setSettings} />;
}

function Loading({ deps, settings }: { deps: Platform; settings: Settings }) {
  const { dark } = useScene(deps.look);
  usePaint(settings, { dark, picture: false });
  return <div className="cm-loading">Loading your times…</div>;
}

function Timer({
  deps,
  library,
  settings,
  setSettings,
}: {
  deps: Platform;
  library: Library;
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
}) {
  const notices = useNotices(startupNotices(library, settings.camera));
  const { notify } = notices;
  const { store } = library;
  const {
    solves: allSolves,
    add: addSolve,
    change: changeSolve,
    changeAll: changeSolves,
    addAll: addSolves,
    remove: removeSolves,
    take: takeSolves,
    find: findSolve,
  } = useSolves(store, library.solves, notify);
  const [session, setSession] = useState(() => {
    const newest = library.solves.at(-1);
    return loadSession(deps.storage) ?? (newest ? sessionOf(newest) : MAIN);
  });
  const solves = useMemo(() => inSession(allSolves, session), [allSolves, session]);
  const sessions = useMemo(() => sessionsIn(allSolves, session), [allSolves, session]);
  const scrambles = useScrambles(deps);
  const { scramble, nextUp, fresh: newScramble } = scrambles;
  const [dialog, setDialog] = useState<Dialog>(null);
  const [menu, setMenu] = useState(false);
  const [lookingForPhone, setLookingForPhone] = useState(false);
  const [menuGroup, setMenuGroup] = useState<string | null>("camera");
  const [taken, setTaken] = useState(0);
  const [search, setSearch] = useState<string | null>(null);
  const [sort, setSort] = useState<SortKey>(null);

  const training = useTraining({ deps, store, notify });
  const toRead = training.open
    ? { scramble: training.forCamera?.scramble ?? null, drill: training.forCamera?.drill ?? null }
    : { scramble, drill: null };
  const toReadRef = useRef(toRead);
  useLayoutEffect(() => {
    toReadRef.current = toRead;
  });

  useEffect(() => saveSettings(deps.storage, settings), [settings, deps]);

  useLayoutEffect(() => {
    document.documentElement.style.fontSize = `${2 * Number(settings.zoom)}vh`;
  }, [settings.zoom]);

  const format: TimeFormat = useMemo(
    () => ({ milli: settings.useMilli, format: settings.timeFormat }),
    [settings.useMilli, settings.timeFormat],
  );
  const known = useCameras(deps.storage);
  const camera = useCapture(deps, {
    chosen: known.cameras.chosen,
    onMissing: ({ id, name }) =>
      notify(
        id === PHONE.id && phone.foundButMissing()
          ? PHONE_UNREACHABLE
          : `${name || "The camera"} is not connected, so the default camera is on.`,
      ),
  });
  const video = useSavedVideo({
    deps,
    store,
    camera,
    capGb: settings.videoCapGb,
    solves: allSolves,
    findSolve,
    changeSolve,
    notify,
  });
  const stream =
    camera.capture.status === "accepted" && camera.capture.source.kind === "camera"
      ? camera.capture.source.stream
      : null;
  const source = camera.capture.status === "closed" ? null : camera.source;
  const opened = source?.kind === "camera" ? source.stream : null;
  const using = opened && cameraOf(opened);
  const cameraId = using?.id ?? null;
  const upright = camera.capture.status === "accepted" && camera.capture.height > camera.capture.width;
  const here = known.forCamera(cameraId, upright);
  const cameraList = useCameraList(deps.cameras, dialog?.type === "guide", opened);
  const { onOldWrists } = known;
  useEffect(() => {
    if (cameraId !== null) onOldWrists(cameraId);
  }, [cameraId, onOldWrists]);
  const patchSettings = useCallback(
    (patch: Partial<Settings>) => setSettings((s) => ({ ...s, ...patch })),
    [setSettings],
  );
  const own = useOwnLook({ platform: deps.look, store, settings, onChange: patchSettings, notify });
  const { dark } = useScene(deps.look);
  usePaint(settings, { dark, picture: own.url !== null });
  const watcherRef = useRef<FrameWatcher | null>(null);
  const analysis = useAnalysis({
    analysis: deps.analysis,
    store,
    stream,
    place: {
      id: cameraId,
      position: here.position,
      learned: here.learned,
      onPosition: known.onPosition,
      onOldPosition: known.onOldPosition,
    },
    watcherRef,
    setupOpen: dialog?.type === "analysis" || dialog?.type === "guide",
    scramble: toRead.scramble,
    checkScramble: settings.scrCheck,
    notify,
    onFault: (fault) => {
      const solve = findSolve(fault.id);
      if (!solve || solve.penalty !== fault.was) return;
      const { penalty, text } = penaltyFor(fault, formatSolve(solve, format));
      if (penalty !== solve.penalty) changeSolve(solve.id, (s) => ({ ...s, penalty }));
      if (text) notify(text);
    },
    onDrilled: training.onRead,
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
  const { open: isTraining, finish: finishTry } = training;
  const onFinish = useCallback(
    (ms: number, penalty: Penalty, inspectionMs: number | null, stoppedAt: number) => {
      const finishedAt = deps.today().getTime();
      if (isTraining)
        return finishTry(ms, (id) => stopAnalysis({ id, ms, penalty: "OK" }, { finishedAt, inspectionMs, stoppedAt }));
      const { made, wrong } = startedFrom();
      const solve = addSolve(
        withSession(
          {
            ms,
            penalty,
            scramble: made ?? toReadRef.current.scramble ?? "",
            date: Math.floor(finishedAt / 1000),
            ...(wrong ? { wrongScramble: true as const } : {}),
          },
          session,
        ),
        { finishedAt, inspectionMs },
      );
      finishFootage(solve.id);
      stopAnalysis(solve, { finishedAt, inspectionMs, stoppedAt });
      newScramble();
    },
    [addSolve, finishFootage, stopAnalysis, startedFrom, newScramble, deps, isTraining, finishTry, session],
  );
  const { timer, currentPhase, dispatch } = useTimer(deps, settings, onFinish);
  const statsOptions = useMemo(
    () => ({ trimBetter: settings.trimBetter, trimWorse: settings.trimWorse, milli: settings.useMilli }),
    [settings.trimBetter, settings.trimWorse, settings.useMilli],
  );
  const stats = useMemo(() => computeStats(solves, statsOptions), [solves, statsOptions]);
  const progress = useProgress({
    store,
    solves,
    stats,
    saved: analysis.saved + taken,
    today: deps.today,
    notify,
  });
  const recap = useRecap({
    store,
    solves,
    stats,
    saved: analysis.saved + taken,
    ways: training.kept.ways,
    algorithms: analysis.algorithms,
    today: deps.today,
    notify,
  });
  const hands = useHandsFree({
    watcherRef,
    smallPicture: deps.analysis?.smallPicture,
    cameraId,
    upright,
    places: here.places,
    onPlaces: (places) => {
      if (cameraId !== null) known.onWrists(cameraId, places);
    },
    stream: analysis.setup.canCheck ? stream : null,
    on: settings.handsFree,
    setupOpen: dialog?.type === "hands",
    blocked: () => dialog !== null || recap.open || progress.open || menu || document.hidden || typingInTextBox(),
    endsSolved: () => !isTraining || !training.forCamera || training.forCamera.drill.step === "pll",
    currentPhase,
    dispatch,
    notify,
  });
  const { release: releaseHands, stopLesson } = hands;
  const placeToLearn = analysis.setup.canCheck && !here.learned && known.cameras.positions.size > 0;
  const wristsToLearn = stream && settings.handsFree && !here.taught && known.cameras.wrists.size > 0;
  const toSetUp = wristsToLearn
    ? `Set up camera, then ${placeToLearn ? "go through Camera and Hands-free" : "Hands-free"}`
    : placeToLearn
      ? "Set up camera"
      : "";
  const newCamera = toSetUp && dialog === null ? { id: cameraId, name: using?.name || "This camera" } : null;
  const [newId, newName] = [newCamera?.id ?? null, newCamera?.name];
  const toldAbout = useRef(new Set<string>());
  useEffect(() => {
    if (newId === null || toldAbout.current.has(newId)) return;
    toldAbout.current.add(newId);
    notify(`${newName} is new here. Open ☰, then Camera, then ${toSetUp}.`);
  }, [newId, newName, toSetUp, notify]);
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
    if (leftIdle && !isTraining) startFootage();
    else cancelFootage();
  }, [leftIdle, isTraining, startFootage, cancelFootage]);
  const { arm: armAnalysis, started: startedAnalysis, cancel: cancelAnalysis } = analysis;
  useEffect(() => {
    const { scramble: from, drill } = toReadRef.current;
    if (!leftIdle) cancelAnalysis();
    else if (from !== null || !isTraining) armAnalysis(from, drill);
  }, [leftIdle, isTraining, armAnalysis, cancelAnalysis]);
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
  const phoneConnected = stream !== null && cameraId === PHONE.id;
  const phone = usePhone(deps.phone, {
    wanted: lookingForPhone || (settings.camera && known.cameras.chosen?.id === PHONE.id),
    free: !leftIdle && cameraId !== PHONE.id && camera.capture.status !== "opening",
    connected: phoneConnected,
    onFound: () => {
      known.choose(PHONE);
      setSettings((s) => ({ ...s, camera: true }));
      camera.open(PHONE);
    },
  });
  const { tryAgain: tryPhoneAgain } = phone;
  const onLookingForPhone = useCallback(
    (looking: boolean) => {
      if (looking) tryPhoneAgain();
      setLookingForPhone(looking);
    },
    [tryPhoneAgain],
  );
  const cameraOn = camera.capture.status !== "closed" && camera.source?.kind !== "file";
  const cameraPanel = cameraView(camera.capture);
  const upload = useRef<HTMLInputElement>(null);
  const importFile = useRef<HTMLInputElement>(null);

  const closeDialog = () => {
    stopLesson();
    setDialog(null);
  };

  useGlobalKeys({
    open: { dialog: dialog !== null || recap.open || progress.open, menu },
    closeOverlay: () =>
      dialog ? closeDialog() : menu ? setMenu(false) : progress.open ? progress.close() : recap.close(),
    clearSearch: () => setSearch(null),
    undo: training.open && !solving ? training.undo : null,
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
    account.onDeleted([solve]);
    removeSolves([solve]);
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
      const solve = solves[index];
      if (solve && claimTimer()) setDialog({ type: "solve", id: solve.id, ...(step === undefined ? {} : { step }) });
    },
    [claimTimer, solves],
  );
  const openGuide = () => {
    if (!claimTimer()) return;
    stopLesson();
    if (analysis.setup.problem === null && analysis.setup.timing === null) analysis.setup.onTime();
    setDialog({ type: "guide" });
  };
  const toggleSort = useCallback((col: SortKey) => setSort((s) => (s === col ? null : col)), []);
  const copy = (text: string) => void deps.clipboard(text).catch(() => {});
  const canInstall = useSyncExternalStore(deps.install?.watch ?? neverChanges, () => deps.install?.ready() ?? false);
  const transfer = useTransfer({
    deps,
    store,
    solves: allSolves,
    session,
    settings,
    kept: training.kept,
    onKept: training.addKept,
    addAll: addSolves,
    onSettings: setSettings,
    onAdding: () => setDialog(null),
    notify,
  });
  const local = useMemo(
    () => ({
      load: store.load,
      analyses: store.analyses,
      take: async (changes: Changes) => {
        const gone = new Set(changes.remove.map(({ id }) => id));
        setDialog((now) => (now?.type === "stats" || (now?.type === "solve" && gone.has(now.id)) ? null : now));
        await takeSolves(changes);
        setTaken((n) => n + 1);
      },
    }),
    [store, takeSolves],
  );
  const account = useAccount({
    account: deps.account,
    storage: deps.storage,
    today: deps.today,
    confirm: deps.confirm,
    notify,
    local,
    stuck: store !== deps.solveStore,
    idle: !leftIdle,
    solves: allSolves,
    saved: analysis.saved,
    settings,
    onSettings: patchSettings,
    kept: training.kept,
    onKept: training.setKept,
    backUp: transfer.backUp,
  });

  const shown = view(timer, deps.now(), { update: settings.timeU, format });
  const order = useMemo(
    () => queryList(solves, stats.rows, search ?? "", sort, format),
    [solves, stats, search, sort, format],
  );
  const pbs = useMemo(() => personalBests(stats), [stats]);
  const savedOrTaken = analysis.saved + taken;
  const openIndex = dialog?.type === "solve" ? solves.findIndex(({ id }) => id === dialog.id) : -1;
  const openedSolve = solves[openIndex];
  const review = useReview(store, deps.openVideoFile, openedSolve, notify, savedOrTaken);

  const latest = useLatestAnalysis(store, solves.at(-1)?.id, savedOrTaken);
  const { ways } = training.kept;
  const { algorithms } = analysis;
  const ownHistory = useMemo(() => {
    const ids = new Set(solves.map(({ id }) => id));
    return (history: readonly AnalysisRecord[] = []) => history.filter(({ id }) => ids.has(id));
  }, [solves]);
  const reviewHistory = useMemo(() => ownHistory(review?.history), [ownHistory, review?.history]);
  const latestHistory = useMemo(() => ownHistory(latest?.history), [ownHistory, latest?.history]);
  const movesInReview = useMemo(() => movesNeeded(reviewHistory, ways, algorithms), [reviewHistory, ways, algorithms]);
  const movesInLatest = useMemo(() => movesNeeded(latestHistory, ways, algorithms), [latestHistory, ways, algorithms]);

  const openSession = (typed: string) => {
    const name = sessionName(typed);
    if (!name || !claimTimer()) return;
    saveSession(deps.storage, name);
    setSession(name);
    setSearch(null);
    setDialog(null);
  };
  const renameSession = (from: string, typed: string) => {
    const to = sessionName(typed);
    const known = sessions.find(({ name }) => name === to);
    if (!to || to === from) return;
    if (known && !deps.confirm(`"${to}" is there already. Put the solves of both in one session?`)) return;
    changeSolves(
      (solve) => sessionOf(solve) === from,
      (solve) => withSession(solve, to),
    );
    if (from !== session) return;
    saveSession(deps.storage, to);
    setSession(to);
  };
  const deleteSession = (name: string) => {
    const gone = inSession(allSolves, name);
    const videos = gone.some(({ video: saved }) => saved) ? " and their saved videos" : "";
    const what = `Delete "${name}" with its ${gone.length.toLocaleString("en-US")} solves${videos}? This can't be undone.`;
    if (gone.length > 0 && !deps.confirm(what)) return;
    for (const { id } of gone) video.forgetSolve(id);
    account.onDeleted(gone);
    removeSolves(gone);
    if (name !== session) return;
    const next = sessions.find((other) => other.name !== name)?.name ?? MAIN;
    saveSession(deps.storage, next);
    setSession(next);
  };

  const openStats = (measure: Measure, which: "current" | "best") => {
    const round = findRound(stats, measure, which);
    if (round && claimTimer()) setDialog({ type: "stats", measure, start: round.start });
  };

  const last = stats.rows.at(-1);
  const previous = stats.rows.at(-2);
  const zero = format.milli ? "0.000" : "0.00";
  const lastTry = training.panel.last;
  const lastTime = training.open
    ? lastTry && formatSingle(lastTry.ms, format)
    : solves.length > 0
      ? formatSolve(solves.at(-1)!, format)
      : null;
  const display = shown.text ?? lastTime ?? zero;
  const diff =
    shown.text === null &&
    !training.open &&
    settings.showDiff !== "n" &&
    last &&
    previous &&
    Number.isFinite(last.time) &&
    Number.isFinite(previous.time)
      ? last.time - previous.time
      : null;
  const landed = timer.phase === "solving" && timer.pausedAt !== undefined;
  const cleared = settings.clearScreen && (timer.phase === "holding" || (solving && !landed));
  const ownScramble = landed ? (nextUp ?? scramble) : scramble;
  const shownScramble = !training.open
    ? ownScramble
    : training.wanted
      ? (training.task?.scramble ?? null)
      : "Pick a case to train";
  const facelets = useMemo(() => (isTraining ? null : netFacelets(shownScramble)), [isTraining, shownScramble]);

  const arrows = training.open ? training : scrambles;
  const whenIdle = (go: (() => void) | null) => go && (() => void (claimTimer() && go()));
  const allCases = training.open && dialog?.type === "cases";

  const openTrainer = (drill?: Drill) => {
    if (!claimTimer()) return;
    recap.close();
    progress.close();
    training.start(drill && { list: drill.set, ...(drill.set === "cross" ? {} : { picked: drill.keys }) });
  };
  const menuEntries: MenuEntry[] = [
    { icon: "practice", name: "Practice", onPick: () => openTrainer() },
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
        { icon: "export", name: "Export", onPick: transfer.exportAll },
        { icon: "backup", name: "Full backup", onPick: () => void transfer.backUp() },
        ...(deps.account
          ? [
              {
                icon: "account" as const,
                name: "Account",
                state: !account.person ? "Sign in" : account.state.problem ? "Not synced" : "Signed in",
                onPick: () => setDialog({ type: "account" }),
              },
            ]
          : []),
      ],
    },
    {
      id: "help",
      name: "Help",
      icon: "help",
      items: [
        ...(canInstall ? [{ icon: "install" as const, name: "Install app", onPick: () => deps.install?.ask() }] : []),
        ...(deps.account
          ? [{ icon: "shield" as const, name: "Privacy", onPick: () => deps.openUrl(deps.account!.privacyPage) }]
          : []),
        { icon: "book", name: "Credits", onPick: () => setDialog({ type: "credits" }) },
      ],
    },
  ];

  const vars = {
    "--timer-size": String(settings.timerSize),
  } as CSSProperties;
  const heardNote = solving ? null : analysis.scrambleNote;
  const scrambleNote = heardNote && (training.open ? renamed(heardNote, turnedOver) : heardNote);
  const trainingMean = meanMs(training.attempts);
  const hide: CSSProperties | undefined = cleared ? { visibility: "hidden", opacity: 0 } : undefined;

  return (
    <div
      className={cleared ? "cm cm-cleared" : "cm"}
      style={vars}
      data-testid="app"
      data-training={training.open || undefined}
      data-all-cases={allCases || undefined}
      data-recap={recap.open || progress.open || undefined}
      onClick={() => setMenu(false)}
    >
      {own.url && <div className="cm-picture" data-testid="picture" style={{ backgroundImage: `url("${own.url}")` }} />}
      <Topbar
        scramble={shownScramble}
        settings={settings}
        note={scrambleNote}
        style={hide}
        menuOpen={menu}
        onMenu={() => (menu ? setMenu(false) : claimTimer() && setMenu(true))}
        arrows={
          training.open && !training.wanted
            ? null
            : { previous: whenIdle(arrows.previous), next: whenIdle(arrows.next) }
        }
      />
      {scrambleNote && <ScrambleNote note={scrambleNote} />}
      {menu && (
        <Menu
          entries={menuEntries}
          open={menuGroup}
          onOpen={setMenuGroup}
          onPicked={() => setMenu(false)}
          onSettings={() => setDialog({ type: "option" })}
        />
      )}
      {training.open && (
        <PracticeRail
          list={training.list.training.list}
          style={hide}
          onTimer={() => {
            if (!claimTimer()) return;
            closeDialog();
            training.stop();
          }}
          onList={(list) => {
            if (!claimTimer()) return;
            if (list === "cross") closeDialog();
            training.list.onList(list);
          }}
          onTimes={() => claimTimer() && setDialog({ type: "tries" })}
        />
      )}
      {training.open && !allCases && (
        <CaseList {...training.list} style={hide} onExpand={() => claimTimer() && setDialog({ type: "cases" })} />
      )}
      {allCases && <CaseBoard {...training.list} onShrink={closeDialog} />}
      {!training.open && (
        <aside className="cm-stats cm-board" aria-label="Statistics" style={hide}>
          <SessionPicker
            sessions={sessions}
            current={session}
            onPick={openSession}
            onEdit={() => claimTimer() && setDialog({ type: "sessions" })}
          />
          {settings.statSum && <StatsPanel stats={stats} format={format} onOpen={openStats} />}
          <div className="cm-summary">
            <div>
              solve: {solves.filter((s) => s.penalty !== "DNF").length}/{solves.length}
            </div>
            <div>mean: {formatAverage(stats.mean, format)}</div>
            {solves.length > 0 && (
              <div className="cm-summary-links">
                <button type="button" className="cm-linkbtn" onClick={() => claimTimer() && recap.start()}>
                  Recap
                </button>
                <button type="button" className="cm-linkbtn" onClick={() => claimTimer() && progress.start()}>
                  Progress
                </button>
              </div>
            )}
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
      )}
      {training.open && !allCases && <TrainPanel {...training.panel} task={training.task} style={hide} />}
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
        aria-label="File to import"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) void transfer.importFile(file);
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
          settings.showAvg && !training.open
            ? (["ao5", "ao12"] as const)
                .filter((k) => stats.current[k] !== null)
                .map((k) => ({ kind: k, time: formatAverage(stats.current[k], format) }))
            : []
        }
        inspectionIcon={settings.useIns !== "n" && settings.showIns}
        onAverage={(kind) => openStats(kind, "current")}
        averagesStyle={hide}
        roomBelow={training.open || cameraPanel !== null || latest !== null}
      >
        {training.open && trainingMean !== null && (
          <p className="cm-train-mean" style={hide}>
            This training: {formatAverage(trainingMean, format)} mean
          </p>
        )}
        {!training.open && latest && (timer.phase === "idle" || cleared) && (
          <Splits
            record={latest.record}
            algorithms={algorithms}
            movesFor={movesInLatest}
            style={hide}
            onOpen={(step) => openSolve(solves.length - 1, step)}
          />
        )}
        {!training.open &&
          allSolves.length === 0 &&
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
      <div className="cm-net cm-board" style={hide} hidden={!cameraPanel && !facelets}>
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

      {progress.page && (
        <Progress
          {...progress.page}
          session={sessions.length > 1 ? session : ""}
          format={format}
          onClose={progress.close}
        />
      )}
      {recap.page && (
        <Recap
          {...recap.page}
          format={format}
          crossLength={training.list.training.crossLength}
          onSolve={openSolve}
          onDrill={openTrainer}
          onClose={recap.close}
        />
      )}
      <Notices notices={notices.shown} style={hide} onDismiss={notices.dismiss} />
      {dialog && !allCases && <div className="cm-gray" data-testid="overlay" onClick={closeDialog} />}
      {dialog?.type === "solve" && openedSolve && review && (
        <SolvePopup
          number={openIndex + 1}
          solve={openedSolve}
          video={video.popup(openedSolve, openIndex + 1, () => setDialog(null))}
          review={{
            ...review,
            history: reviewHistory,
            algorithms,
            movesFor: movesInReview,
            showReplay: deps.showReplay,
            tps: settings.betterTps,
            onTps: (betterTps) => setSettings((s) => ({ ...s, betterTps })),
            onReadings: review.readings
              ? () => deps.download(`cubemetrics_solve${openIndex + 1}_readings.json`, review.readings!)
              : null,
          }}
          format={format}
          {...(dialog.step === undefined ? {} : { opensOn: dialog.step })}
          sessions={sessions.map(({ name }) => name)}
          onSession={(name) => {
            changeSolve(openedSolve.id, (s) => withSession(s, name));
            setDialog(null);
            notify(`The solve is now in "${name}".`);
          }}
          onPenalty={(penalty: Penalty) => changeSolve(openedSolve.id, (s) => ({ ...s, penalty }))}
          onComment={(comment) => changeSolve(openedSolve.id, (s) => ({ ...s, comment }))}
          onScramble={(scramble) => changeSolve(openedSolve.id, (s) => withScramble(s, scramble))}
          onDelete={() => remove(openIndex)}
          onCopy={copy}
          onOpenUrl={deps.openUrl}
          onRetry={() => {
            scrambles.again(openedSolve.scramble);
            recap.close();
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
          cameras={cameraList}
          cameraId={cameraId}
          phone={
            deps.phone ? { link: deps.phone.link(), connected: phoneConnected, onLooking: onLookingForPhone } : null
          }
          onChoose={(choice) => {
            known.choose(choice);
            setSettings((s) => ({ ...s, camera: true }));
            camera.open(choice);
          }}
          onCamera={() => {
            setSettings((s) => ({ ...s, camera: true }));
            camera.camera();
          }}
          onHands={() => setDialog({ type: "hands" })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.type === "hands" && (
        <HandsSetup
          {...hands.setup}
          onCamera={openGuide}
          onTurnOn={settings.handsFree ? null : () => setSettings((s) => ({ ...s, handsFree: true }))}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === "tries" && (
        <PracticeTimes
          tries={training.kept.tries}
          format={format}
          opensOn={PRACTICE_SHOWS[training.list.training.list]}
          onRemove={training.onRemoveTry}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === "credits" && <Credits onClose={closeDialog} />}
      {dialog?.type === "sessions" && (
        <Sessions
          sessions={sessions}
          current={session}
          onPick={openSession}
          onRename={renameSession}
          onDelete={deleteSession}
          onClose={closeDialog}
        />
      )}
      {dialog?.type === "account" && deps.account && (
        <Account
          email={account.person?.email ?? null}
          state={account.state}
          privacyPage={deps.account.privacyPage}
          onSignIn={account.signIn}
          onSync={account.sync}
          onSignOut={account.signOut}
          onDelete={() =>
            deps.confirm(
              "Delete your account, and the solves, settings and practice stored in it? This can't be undone. The solves on this computer stay.",
            ) && account.deleteEverything()
          }
          onClose={closeDialog}
        />
      )}
      {dialog?.type === "option" && (
        <OptionDialog
          settings={settings}
          storage={video.storageInfo}
          files={own.files}
          onChange={(patch) => {
            patchSettings(patch);
            if (patch.handsFree && !here.taught) notify(TEACH_HANDS);
          }}
          onReset={() => deps.confirm("Reset all settings to default?") && setSettings(DEFAULTS)}
          onExport={transfer.exportAll}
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
