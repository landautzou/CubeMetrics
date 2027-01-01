import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shortestCross } from "../analysis/crossSolver";
import { scrambleToFacelets } from "../cube/cube";
import type { Platform } from "../platform/browser";
import type { AnalysisRecord, CaseKey, SolveStore } from "../storage/solveStore";
import { counts, seenIn, type Attempt } from "../training/attempt";
import { CROSS, caseFor, drillFor, setupFor, turnedOver, type TrainingCase } from "../training/cases";
import {
  caseTimes,
  createTurns,
  marksBack,
  slowestCases,
  toTrain,
  withMark,
  withWay,
  type CaseTimes,
  type Mark,
  type Training,
} from "../training/progress";
import { withTries, type Try } from "../training/tries";
import { doneFor, wayFor, waysIn, type Way } from "../training/ways";
import { loadTraining, saveTraining } from "./savedData";
import { goOn, here, startTrail, step, type Trail } from "./trail";

const CROSS_TRIES = 40;
const NO_TIMES: CaseTimes = new Map();
const NO_HISTORY: readonly AnalysisRecord[] = [];
const NONE_SLOW: readonly TrainingCase[] = [];
const CHANGES_KEPT = 50;

export interface Task {
  key: CaseKey;
  scramble: string;
  moves: string;
}

type Plan = Pick<Training, "list" | "picked" | "crossLength">;
type Source = Pick<Platform, "nextScramble" | "scrambleTo">;

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

async function crossTask(source: Source, longest: number): Promise<Task> {
  let best: { scramble: string; cross: string[] } | null = null;
  for (let i = 0; i < CROSS_TRIES && (best === null || best.cross.length > longest); i++) {
    const scramble = await source.nextScramble();
    const cross = shortestCross(scrambleToFacelets(scramble));
    if (best === null || cross.length < best.cross.length) best = { scramble, cross };
  }
  return { key: CROSS, scramble: best!.scramble, moves: best!.cross.join(" ") };
}

async function taskFor(source: Source, key: CaseKey, longest: number): Promise<Task> {
  const one = caseFor(key);
  if (!one) return crossTask(source, longest);
  return { key, scramble: await source.scrambleTo(setupFor(one, Math.random)), moves: one.moves };
}

export function useTraining(options: {
  deps: Source & Pick<Platform, "storage" | "today">;
  store: SolveStore;
  notify: (text: string) => void;
}) {
  const { deps, store, notify } = options;
  const [training, setTraining] = useState<Training>(() => loadTraining(deps.storage));
  const [open, setOpen] = useState(false);
  const [times, setTimes] = useState(NO_TIMES);
  const [history, setHistory] = useState(NO_HISTORY);
  const [trail, setTrail] = useState<Trail<Task>>(startTrail);
  const [waiting, setWaiting] = useState(true);
  const task = waiting ? null : here(trail);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [nextTurn] = useState(() => createTurns(Math.random));
  const current = useRef<Task | null>(null);
  const upcoming = useRef<Promise<Task> | null>(null);
  const request = useRef(0);
  const newest = useRef(training);
  const lastSolve = useRef(0);
  const slow = useRef(NONE_SLOW);
  const [undos, setUndos] = useState<readonly ((now: Training) => Training)[]>([]);
  useEffect(() => saveTraining(deps.storage, training), [deps, training]);

  const put = useCallback((next: Training) => {
    newest.current = next;
    setTraining(next);
  }, []);
  const undoWith = (back: (now: Training) => Training) => setUndos((all) => [...all, back].slice(-CHANGES_KEPT));
  const hold = useCallback(() => {
    current.current = null;
    setWaiting(true);
  }, []);
  const show = useCallback((change: Trail<Task> | ((was: Trail<Task>) => Trail<Task>), now: Task) => {
    current.current = now;
    setTrail(change);
    setWaiting(false);
  }, []);
  const prepare = useCallback(
    (plan: Plan) => {
      const key = nextTurn(toTrain(plan, slow.current));
      return key === null ? null : taskFor(deps, key, plan.crossLength);
    },
    [deps, nextTurn],
  );
  const wait = useCallback(
    (wanted: Promise<Task> | null, plan: Plan) => {
      const mine = ++request.current;
      hold();
      wanted?.then(
        (next) => {
          if (mine !== request.current) return;
          show((was) => goOn(was, next), next);
          upcoming.current ??= prepare(plan);
          upcoming.current?.catch(() => (upcoming.current = null));
        },
        (error: unknown) => {
          if (mine === request.current) notify(`The scramble could not be made: ${reason(error)}`);
        },
      );
    },
    [hold, show, prepare, notify],
  );
  const advance = useCallback(
    (plan: Plan) => {
      const next = upcoming.current ?? prepare(plan);
      upcoming.current = null;
      wait(next, plan);
    },
    [prepare, wait],
  );

  const change = (patch: Partial<Plan>) => {
    const was = newest.current;
    const next = { ...was, ...patch };
    put(next);
    const keys = toTrain(next, slow.current);
    const samePlan = keys.join() === toTrain(was, slow.current).join() && next.crossLength === was.crossLength;
    if (samePlan) return;
    upcoming.current = null;
    const now = current.current;
    const stays = now !== null && now.key !== CROSS && keys.includes(now.key);
    if (stays) {
      setTrail(startTrail(now));
      upcoming.current = prepare(next);
      return;
    }
    setTrail(startTrail());
    advance(next);
  };

  const start = (wanted: Partial<Pick<Training, "list" | "picked">> = {}) => {
    if (wanted.list) {
      upcoming.current = null;
      setTrail(startTrail());
      put({ ...newest.current, ...wanted });
    }
    setOpen(true);
    const opened = request.current;
    const begin = () => {
      if (request.current === opened) advance(newest.current);
    };
    store.analyses().then(
      (found) => {
        const known = caseTimes(found);
        slow.current = slowestCases(known);
        const now = newest.current;
        setTimes(known);
        setHistory(found);
        lastSolve.current = found.at(-1)?.id ?? 0;
        put({ ...now, list: now.list === "slowest" && slow.current.length === 0 ? "PLL" : now.list });
        begin();
      },
      () => {
        notify("Your times in solves could not be read, so they are not shown.");
        begin();
      },
    );
  };
  const stop = () => {
    request.current++;
    setOpen(false);
    hold();
  };
  const goTo = (there: Trail<Task> | null) => {
    const now = there && here(there);
    if (!now) return;
    request.current++;
    show(there, now);
  };

  const finish = useCallback(
    (ms: number, read: (id: number) => boolean) => {
      const done = current.current;
      if (!done) return;
      const { tries } = newest.current;
      const id = Math.max(deps.today().getTime(), (tries.at(-1)?.at ?? 0) + 1);
      const seen: Attempt["seen"] = { kind: read(id) ? "reading" : "none" };
      setAttempts((all) => [...all, { id, key: done.key, ms, moves: done.moves, seen }]);
      put({ ...newest.current, tries: withTries(tries, [{ key: done.key, ms, at: id }]) });
      advance(newest.current);
    },
    [advance, deps, put],
  );
  const onRead = useCallback(
    (record: AnalysisRecord) => {
      const seen = seenIn(record);
      setAttempts((all) => all.map((one) => (one.id === record.id ? { ...one, seen } : one)));
      if (!counts({ seen })) {
        const failed = (one: Try): Try => (one.at === record.id ? { ...one, dnf: true } : one);
        put({ ...newest.current, tries: newest.current.tries.map(failed) });
      }
      if (seen.kind !== "read") return;
      for (const { key, moves } of waysIn(record))
        put({ ...newest.current, ways: withWay(newest.current.ways, key, moves, lastSolve.current) });
    },
    [put],
  );

  const lastUndo = undos.at(-1);
  const undo = lastUndo
    ? () => {
        put(lastUndo(newest.current));
        setUndos(undos.slice(0, -1));
      }
    : null;

  const last = attempts.at(-1) ?? null;
  const slowest = useMemo(() => slowestCases(times), [times]);
  const { ways, showMoves } = training;
  const wayOf = useCallback(
    (key: CaseKey): Way | null => {
      const one = caseFor(key);
      return one && wayFor(one, doneFor(key, history, ways));
    },
    [history, ways],
  );
  const earlier = waiting ? null : step(trail, -1);
  const later = waiting ? null : step(trail, 1);
  return {
    open,
    start,
    stop,
    finish,
    onRead,
    task,
    wanted: toTrain(training, slowest).length > 0,
    previous: earlier && (() => goTo(earlier)),
    next: waiting ? null : later ? () => goTo(later) : () => advance(training),
    forCamera: useMemo(
      () => (task ? { scramble: turnedOver(task.scramble), drill: drillFor(task.key) } : null),
      [task],
    ),
    attempts,
    list: {
      training,
      times,
      slowest,
      onList: (list: Training["list"]) => change({ list }),
      onPick: (picked: readonly CaseKey[]) => change({ picked }),
      onCrossLength: (crossLength: Training["crossLength"]) => change({ crossLength }),
      onMark: (keys: readonly CaseKey[], mark: Mark | null) => {
        const { marks } = newest.current;
        if (keys.every((key) => (marks[key] ?? null) === mark)) return;
        put({ ...newest.current, marks: withMark(marks, keys, mark) });
        undoWith((now) => ({ ...now, marks: marksBack(now.marks, keys, marks) }));
      },
      onUndo: undo,
    },
    undo,
    onRemoveTry: (one: Try) => {
      put({ ...newest.current, tries: newest.current.tries.filter(({ at }) => at !== one.at) });
      setAttempts((all) => all.filter(({ id }) => id !== one.at));
      undoWith((now) => ({ ...now, tries: withTries(now.tries, [one]) }));
    },
    panel: {
      last,
      times,
      wayOf,
      showMoves,
      onShowMoves: (wanted: boolean) => put({ ...newest.current, showMoves: wanted }),
      onAgain: () => last && wait(taskFor(deps, last.key, training.crossLength), training),
    },
    kept: useMemo(
      () => ({ marks: training.marks, ways: training.ways, tries: training.tries }),
      [training.marks, training.ways, training.tries],
    ),
    setKept: (kept: Pick<Training, "marks" | "ways" | "tries">) => put({ ...newest.current, ...kept }),
    addKept: ({ marks, ways: theirs, tries }: Pick<Training, "marks" | "ways" | "tries">) => {
      const now = newest.current;
      put({
        ...now,
        marks: { ...marks, ...now.marks },
        ways: { ...theirs, ...now.ways },
        tries: withTries(now.tries, tries),
      });
    },
  };
}
