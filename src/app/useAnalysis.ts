import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { AnalysisPlatform } from "../platform/browser";
import {
  EMPTY_KIT,
  KIT_PARTS,
  checkJson,
  kitReady,
  parseTiming,
  timingVerdict,
  type KitPart,
  type KitSource,
  type KitState,
} from "../analysis/kit";
import type { SetupFolder } from "../analysis/siteFiles";
import { CHECK_MS, checkCamera, holdFinding, type Finding } from "../analysis/cameraCheck";
import { createSession, readerFree, type Fault, type Session } from "../analysis/session";
import type { Box, FrameSize } from "../reading/finder";
import { analysisFor, keepReadings } from "../storage/library";
import type { AnalysisRecord, SavedSolve, SolveStore } from "../storage/solveStore";
import { cameraFromHold } from "../tracking/naming";
import type { Reading } from "../tracking/readings";
import type { CubeSight } from "../hands/cube";
import { useScrambleCheck } from "./useScrambleCheck";

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

interface KitFile {
  blob: Blob;
  from: KitSource;
}

const filled = (blob: Blob | null) => (blob && blob.size > 0 ? blob : null);

async function kitFile(platform: AnalysisPlatform, file: KitPart): Promise<KitFile | null> {
  const kept = filled(await platform.files.read(file));
  if (kept) return { blob: kept, from: "kept" };
  const site = await platform.siteFile(file);
  return site && filled(site.blob) && site;
}

async function loadKit(platform: AnalysisPlatform): Promise<KitState> {
  const [reader, detector, algorithms, habits, timing] = await Promise.all([
    kitFile(platform, "reader"),
    kitFile(platform, "detector"),
    kitFile(platform, "algorithms"),
    kitFile(platform, "habits"),
    platform.files.read("timing").then((blob) => blob?.text() ?? null),
  ]);
  const parsedTiming = (() => {
    try {
      return timing === null ? null : parseTiming(JSON.parse(timing));
    } catch {
      return null;
    }
  })();
  const list = algorithms && checkJson("algorithms", await algorithms.blob.text());
  const kept = habits && checkJson("habits", await habits.blob.text());
  const parts = { reader, detector, algorithms, habits };
  return {
    reader: reader !== null,
    detector: detector !== null,
    algorithms: list?.ok ? list.value : null,
    habits: kept?.ok ? kept.value : null,
    timing: parsedTiming,
    from: Object.fromEntries(Object.entries(parts).map(([part, file]) => [part, file?.from])),
  };
}

const copied = (r: Reading): Reading => ({
  at: r.at,
  present: r.present.slice(),
  stickers: r.stickers.slice(),
  pose: r.pose.slice(),
});

const buffersOf = (readings: readonly Reading[]) =>
  readings.flatMap((r) => [r.present.buffer, r.stickers.buffer, r.pose.buffer] as ArrayBuffer[]);

interface Probe {
  frames: number[];
  boxes: (Box | null)[];
  readings: Reading[];
  size: FrameSize | null;
  finishing: boolean;
}

export interface FrameWatcher {
  frame: (frame: VideoFrame, at: number, arrivedAt: number) => void;
  wantsCube: () => boolean;
  cube: (sights: CubeSight[]) => void;
}

export interface StopTiming {
  finishedAt: number;
  inspectionMs: number | null;
  stoppedAt: number;
}

export function useAnalysis(options: {
  analysis: AnalysisPlatform | undefined;
  store: SolveStore;
  stream: MediaStream | null;
  setupOpen: boolean;
  scramble: string | null;
  checkScramble: boolean;
  notify: (text: string) => void;
  onFault: (fault: Fault) => void;
  onAnalysed: (record: AnalysisRecord) => void;
  watcherRef: RefObject<FrameWatcher | null>;
}) {
  const { analysis, store, stream, setupOpen, scramble, checkScramble, notify, onFault, onAnalysed, watcherRef } =
    options;
  const usable = analysis && !analysis.problem ? analysis : null;
  const [kit, setKit] = useState<KitState>(EMPTY_KIT);
  const [folder, setFolder] = useState<SetupFolder | null>(null);
  const [models, setModels] = useState(0);
  const [note, setNote] = useState<string | null>(null);
  const [timingWanted, setTimingWanted] = useState(false);
  const [live, setLive] = useState<{ scramble: string; moves: string[] } | null>(null);
  const [saved, setSaved] = useState(0);
  const [check, setCheck] = useState<Finding[] | "looking" | null>(null);
  const probe = useRef<Probe | null>(null);
  const lookAt = useRef<((frame: VideoFrame, at: number) => void) | null>(null);
  const startCheck = useRef<(() => void) | null>(null);
  const sightOnly = useRef<((frame: VideoFrame, at: number) => boolean) | null>(null);
  const armed = useRef("");
  const kitRef = useRef(kit);
  const timingRef = useRef(timingWanted);
  const notifyRef = useRef(notify);
  const faultRef = useRef(onFault);
  const analysedRef = useRef(onAnalysed);
  useLayoutEffect(() => {
    kitRef.current = kit;
    timingRef.current = timingWanted;
    notifyRef.current = notify;
    faultRef.current = onFault;
    analysedRef.current = onAnalysed;
  });
  const session = useRef<Session<VideoFrame> | null>(null);
  const askTime = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!usable) return;
    let live = true;
    loadKit(usable).then(
      (loaded) => live && setKit(loaded),
      (error: unknown) => live && setNote(`The kept files could not be read: ${reason(error)}`),
    );
    void usable.setupFolder().then((found) => live && setFolder(found));
    return () => {
      live = false;
    };
  }, [usable]);

  const recording = stream !== null && kitReady(kit);
  const scrambleCheck = useScrambleCheck({ platform: recording && checkScramble ? usable : null, scramble });
  const { wants, take, giveBack, arm: armCheck, disarm, startedFrom } = scrambleCheck;
  const beforeStart = useRef<Reading[] | null>(null);
  const readScramble = useRef<((frame: VideoFrame, at: number) => boolean) | null>(null);

  const wantReader = usable !== null && kit.reader && kit.detector && (stream !== null || setupOpen);
  useEffect(() => {
    if (!wantReader || !usable) return;
    let live = true;
    let ready = false;
    let was = "idle";
    const reader = usable.startReader();
    const search = usable.startSearch();
    const current = createSession<VideoFrame>({
      read: (frame, at) => reader.post({ type: "frame", frame, at }, [frame]),
      finishReading: () => reader.post({ type: "finish" }),
      startSearch: (scramble) => {
        const { habits, algorithms } = kitRef.current;
        search.post({ type: "start", scramble, kit: { habits: habits!, algorithms: algorithms?.all ?? [] } });
      },
      push: (readings) => search.post({ type: "readings", readings }, buffersOf(readings)),
      finishSearch: (start, stop) => search.post({ type: "finish", start, stop }),
      penalise: (fault) => faultRef.current(fault),
      save: async (record, clip) => {
        await store.saveAnalysis(record);
        analysedRef.current(record);
        if (clip) await keepReadings(store, record.id, clip);
      },
      wait: (ms, then) => void setTimeout(then, ms),
      report: (why) => notifyRef.current(`Solve analysis: ${why}`),
      changed: (state) => {
        const status = state.now.status;
        if ((status === "done" || status === "failed") && was !== status) setSaved((n) => n + 1);
        was = status;
        if (status === "reading") setLive((was) => was ?? { scramble: armed.current, moves: [] });
        else if (status !== "finishing") setLive(null);
      },
    });
    session.current = current;
    const time = () => {
      if (ready) reader.post({ type: "time" });
    };
    askTime.current = time;
    const look = () => {
      if (!ready) return setNote("The reader is still starting. Try again in a moment.");
      const { now, drains } = current.state;
      if (now.status === "reading" || now.status === "finishing" || drains > 0)
        return setNote("Wait for the last solve's analysis to finish.");
      const looking: Probe = { frames: [], boxes: [], readings: [], size: null, finishing: false };
      probe.current = looking;
      setNote(null);
      setCheck("looking");
      setTimeout(() => {
        if (!live || probe.current !== looking || looking.finishing) return;
        looking.finishing = true;
        reader.post({ type: "finish" });
      }, 2 * CHECK_MS);
    };
    startCheck.current = look;
    const toReader = (frame: VideoFrame, at: number) => {
      const looking = probe.current!;
      looking.frames.push(at);
      reader.post({ type: "frame", frame, at }, [frame]);
      if (at - looking.frames[0]! < CHECK_MS) return;
      looking.finishing = true;
      reader.post({ type: "finish" });
    };
    lookAt.current = toReader;
    const toFollower = (frame: VideoFrame, at: number) => {
      if (probe.current || !readerFree(current.state) || !wants(at)) return false;
      reader.post({ type: "frame", frame, at }, [frame]);
      return true;
    };
    readScramble.current = toFollower;
    const forSight = (frame: VideoFrame, at: number) => {
      if (ready) reader.post({ type: "frame", frame, at, onlySight: true }, [frame]);
      return ready;
    };
    sightOnly.current = forSight;
    const checked = (looked: Probe) => {
      const findings = checkCamera(looked);
      const habits = kitRef.current.habits;
      if (!habits) return setCheck(findings);
      const held = cameraFromHold(looked.readings, habits.camera.side);
      setCheck([...findings, holdFinding(held)]);
      if (!held.ok) return;
      const learned = { uses: habits.uses, camera: held.camera };
      setKit((k) => ({ ...k, habits: learned, from: { ...k.from, habits: "kept" } }));
      usable.files
        .write("habits", new Blob([JSON.stringify(learned)]))
        .catch((error: unknown) => setNote(`The learned camera position could not be kept: ${reason(error)}`));
    };
    reader.listen(
      (message) => {
        if (message.type === "ready") {
          ready = true;
          current.ready();
          if (timingRef.current) time();
        } else if (message.type === "cube") {
          watcherRef.current?.cube(message.sights);
        } else if (message.type === "readings") {
          const looking = probe.current;
          const readings = take(message.readings);
          const shared = readings.length < message.readings.length;
          if (!looking && current.state.drains > 0) return giveBack(readings);
          if (!looking) beforeStart.current?.push(...readings.map(copied));
          if (!looking) return current.readings(readings, shared ? readings.length : message.boxes.length);
          looking.readings.push(...readings);
          looking.boxes.push(...message.boxes);
          looking.size = message.size;
        } else if (message.type === "finished") {
          const looked = probe.current;
          if (!looked?.finishing) return current.finished();
          probe.current = null;
          checked(looked);
        } else if (message.type === "timed") {
          const timing = { ms: message.ms, frames: message.frames };
          setTimingWanted(false);
          setKit((k) => ({ ...k, timing }));
          usable.files.write("timing", new Blob([JSON.stringify(timing)])).catch(() => {});
        } else {
          setTimingWanted(false);
          if (probe.current) {
            probe.current = null;
            setCheck(null);
          }
          current.broken(message.reason);
        }
      },
      (why) => current.broken(why),
    );
    search.listen(
      (message) => {
        const status = current.state.now.status;
        if (message.type === "cube") {
          if (status === "reading" || status === "finishing")
            setLive((was) => was && { scramble: was.scramble, moves: message.moves });
        } else if (message.type === "ending") current.judged(message.ending);
        else
          current.analysed(
            message.type === "analysed" ? message.result : { ok: false, reason: message.reason, clip: null },
          );
      },
      (why) => current.broken(why),
    );
    Promise.all([kitFile(usable, "reader"), kitFile(usable, "detector")])
      .then(async ([readerFile, detectorFile]) => {
        if (!readerFile || !detectorFile) throw new Error("the kept models could not be read");
        const [readerModel, detectorModel] = await Promise.all([
          readerFile.blob.arrayBuffer(),
          detectorFile.blob.arrayBuffer(),
        ]);
        if (live)
          reader.post({ type: "start", reader: readerModel, detector: detectorModel }, [readerModel, detectorModel]);
      })
      .catch((error: unknown) => live && current.broken(reason(error)));
    return () => {
      live = false;
      setLive(null);
      reader.stop();
      search.stop();
      if (session.current === current) session.current = null;
      if (askTime.current === time) askTime.current = null;
      if (startCheck.current === look) startCheck.current = null;
      if (lookAt.current === toReader) lookAt.current = null;
      if (readScramble.current === toFollower) readScramble.current = null;
      if (sightOnly.current === forSight) sightOnly.current = null;
      probe.current = null;
      setCheck((was) => (was === "looking" ? null : was));
    };
  }, [wantReader, usable, store, models, wants, take, giveBack, watcherRef]);

  useEffect(() => {
    if (!stream || !wantReader || !usable) return;
    return usable.watchFrames(stream, (frame, at, arrivedAt) => {
      watcherRef.current?.frame(frame, at, arrivedAt);
      if (probe.current && !probe.current.finishing && lookAt.current) return lookAt.current(frame, at);
      if (session.current?.frame(frame, at, arrivedAt) || readScramble.current?.(frame, at)) return;
      if (!watcherRef.current?.wantsCube() || !sightOnly.current?.(frame, at)) frame.close();
    });
  }, [stream, wantReader, usable, watcherRef]);

  const pick = useCallback(
    async (part: KitPart, file: File) => {
      if (!usable) return;
      const label = KIT_PARTS.find((p) => p.part === part)!.label;
      try {
        if (part === "reader" || part === "detector") {
          if (file.size === 0) return setNote(`${file.name} is empty.`);
          await usable.files.write(part, file);
          await usable.files.write("timing", new Blob(["null"]));
          setKit((k) => ({ ...k, [part]: true, timing: null, from: { ...k.from, [part]: "kept" } }));
          setModels((n) => n + 1);
          setTimingWanted(true);
        } else if (part === "habits") {
          const checked = checkJson(part, await file.text());
          if (!checked.ok) return setNote(checked.problem);
          await usable.files.write(part, file);
          setKit((k) => ({ ...k, habits: checked.value, from: { ...k.from, [part]: "kept" } }));
        } else {
          const checked = checkJson(part, await file.text());
          if (!checked.ok) return setNote(checked.problem);
          await usable.files.write(part, file);
          setKit((k) => ({ ...k, algorithms: checked.value, from: { ...k.from, algorithms: "kept" } }));
        }
        setNote(`${label}: ${file.name} kept.`);
      } catch (error) {
        setNote(`${file.name} could not be kept: ${reason(error)}`);
      }
    },
    [usable],
  );
  const onCheck = useCallback(() => startCheck.current?.(), []);
  const onTime = useCallback(() => {
    setTimingWanted(true);
    askTime.current?.();
  }, []);

  const arm = useCallback(
    (scramble: string | null) => {
      const from = armCheck() ?? scramble;
      if (!recording) return;
      if (probe.current)
        return notifyRef.current("Solve analysis: the camera check is still running, so this solve is not analysed.");
      armed.current = from ?? "";
      beforeStart.current = [];
      session.current?.arm(from);
    },
    [recording, armCheck],
  );
  const started = useCallback(() => {
    beforeStart.current = null;
  }, []);
  const cancel = useCallback(() => {
    disarm();
    giveBack(beforeStart.current ?? []);
    beforeStart.current = null;
    session.current?.cancel();
  }, [disarm, giveBack]);
  const stop = useCallback(
    (solve: SavedSolve, { finishedAt, inspectionMs, stoppedAt }: StopTiming) =>
      session.current?.stop({ base: analysisFor(solve, finishedAt, inspectionMs), stoppedAt }),
    [],
  );

  return {
    live,
    saved,
    scrambleNote: scrambleCheck.note,
    startedFrom,
    algorithms: kit.algorithms?.byCase ?? null,
    arm,
    started,
    cancel,
    stop,
    setup: {
      problem: analysis ? analysis.problem : "this app was started without the browser's camera tools.",
      parts: KIT_PARTS.map((p) => ({
        ...p,
        from: (p.part === "reader" || p.part === "detector" ? kit[p.part] : kit[p.part] !== null)
          ? (kit.from[p.part] ?? null)
          : null,
      })),
      folder,
      timing: timingWanted ? ("timing" as const) : kit.timing && timingVerdict(kit.timing),
      canTime: kit.reader && kit.detector,
      check,
      canCheck: stream !== null && kit.reader && kit.detector,
      learned: kit.from.habits === "kept",
      onCheck,
      note,
      onPick: (part: KitPart, file: File) => void pick(part, file),
      onTime,
    },
  };
}
