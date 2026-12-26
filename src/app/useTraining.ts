import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shortestCross } from "../analysis/crossSolver";
import { scrambleToFacelets } from "../cube/cube";
import type { Platform } from "../platform/browser";
import type { AnalysisRecord, CaseKey, SolveStore } from "../storage/solveStore";
import { seenIn, type Attempt } from "../training/attempt";
import { CROSS, caseFor, drillFor, setupFor, turnedOver } from "../training/cases";
import {
  caseTimes,
  createTurns,
  slowestCases,
  withMark,
  type CaseTimes,
  type Mark,
  type Training,
} from "../training/progress";
import { loadTraining, saveTraining } from "./savedData";

const FIRST_PICKS = 6;
const CROSS_TRIES = 40;
const NO_TIMES: CaseTimes = new Map();
const HIDDEN = { case: false, moves: false };

export interface Task {
  key: CaseKey;
  scramble: string;
  moves: string;
}

type Plan = Pick<Training, "list" | "picked" | "crossLength">;
type Source = Pick<Platform, "nextScramble" | "scrambleTo">;

const keysOf = ({ list, picked }: Plan): readonly CaseKey[] => (list === "cross" ? [CROSS] : picked);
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
  deps: Source & Pick<Platform, "storage">;
  store: SolveStore;
  notify: (text: string) => void;
}) {
  const { deps, store, notify } = options;
  const [training, setTraining] = useState<Training>(() => loadTraining(deps.storage));
  const [open, setOpen] = useState(false);
  const [times, setTimes] = useState(NO_TIMES);
  const [task, setTask] = useState<Task | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [shown, setShown] = useState(HIDDEN);
  const [nextTurn] = useState(() => createTurns(Math.random));
  const current = useRef<Task | null>(null);
  const upcoming = useRef<Promise<Task> | null>(null);
  const request = useRef(0);
  const attemptId = useRef(0);
  const newest = useRef(training);
  useEffect(() => saveTraining(deps.storage, training), [deps, training]);

  const put = useCallback((next: Training) => {
    newest.current = next;
    setTraining(next);
  }, []);
  const give = useCallback((next: Task | null) => {
    current.current = next;
    setTask(next);
    setShown(HIDDEN);
  }, []);
  const prepare = useCallback(
    (plan: Plan) => {
      const key = nextTurn(keysOf(plan));
      return key === null ? null : taskFor(deps, key, plan.crossLength);
    },
    [deps, nextTurn],
  );
  const wait = useCallback(
    (wanted: Promise<Task> | null, plan: Plan) => {
      const mine = ++request.current;
      give(null);
      wanted?.then(
        (next) => {
          if (mine !== request.current) return;
          give(next);
          upcoming.current ??= prepare(plan);
          upcoming.current?.catch(() => (upcoming.current = null));
        },
        (error: unknown) => {
          if (mine === request.current) notify(`The scramble could not be made: ${reason(error)}`);
        },
      );
    },
    [give, prepare, notify],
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
    const samePlan = keysOf(next).join() === keysOf(was).join() && next.crossLength === was.crossLength;
    if (samePlan) return;
    upcoming.current = null;
    const now = current.current;
    const stays = now !== null && now.key !== CROSS && keysOf(next).includes(now.key);
    if (stays) upcoming.current = prepare(next);
    else advance(next);
  };

  const start = () => {
    setOpen(true);
    const opened = request.current;
    const begin = () => {
      if (request.current === opened) advance(newest.current);
    };
    store.analyses().then(
      (history) => {
        const known = caseTimes(history);
        const slowest = slowestCases(known).map(({ key }) => key);
        const now = newest.current;
        setTimes(known);
        put({
          ...now,
          list: now.list === "slowest" && slowest.length === 0 ? "PLL" : now.list,
          picked: now.picked.length > 0 ? now.picked : slowest.slice(0, FIRST_PICKS),
        });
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
    give(null);
  };

  const finish = useCallback(
    (ms: number, read: (id: number) => boolean) => {
      const done = current.current;
      if (!done) return;
      const id = ++attemptId.current;
      const seen: Attempt["seen"] = { kind: read(id) ? "reading" : "none" };
      setAttempts((all) => [...all, { id, key: done.key, ms, moves: done.moves, seen }]);
      advance(newest.current);
    },
    [advance],
  );
  const onRead = useCallback(
    (record: AnalysisRecord) =>
      setAttempts((all) => all.map((one) => (one.id === record.id ? { ...one, seen: seenIn(record) } : one))),
    [],
  );

  const last = attempts.at(-1) ?? null;
  const slowest = useMemo(() => slowestCases(times), [times]);
  return {
    open,
    start,
    stop,
    finish,
    onRead,
    task,
    waiting: keysOf(training).length > 0,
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
      onMark: (keys: readonly CaseKey[], mark: Mark) =>
        put({ ...newest.current, marks: withMark(newest.current.marks, keys, mark) }),
    },
    panel: {
      last,
      shown,
      onShowCase: () => setShown((was) => ({ ...was, case: true })),
      onShowMoves: () => setShown({ case: true, moves: true }),
      onAgain: () => last && wait(taskFor(deps, last.key, training.crossLength), training),
    },
    marks: training.marks,
    addMarks: (more: Training["marks"]) => put({ ...newest.current, marks: { ...more, ...newest.current.marks } }),
  };
}
