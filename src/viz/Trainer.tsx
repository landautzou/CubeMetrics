import { useState, type CSSProperties } from "react";
import { formatDiff, formatSingle, type TimeFormat } from "../stats/format";
import type { CaseKey } from "../storage/solveStore";
import { compared, type Attempt } from "../training/attempt";
import { CASES, CROSS, caseFor, type TrainingCase } from "../training/cases";
import {
  CROSS_LENGTHS,
  type CaseTime,
  type CaseTimes,
  type CrossLength,
  type ListName,
  type Mark,
  type Marks,
  type Training,
} from "../training/progress";
import { CasePicture } from "./CasePicture";

const LIST_NAMES: readonly [ListName, string][] = [
  ["slowest", "Slowest for you"],
  ["PLL", "PLL"],
  ["OLL", "OLL"],
  ["F2L", "F2L, last pair"],
  ["cross", "Cross"],
];
const MARKS: readonly [Mark, string][] = [
  ["learning", "Learning"],
  ["known", "Known"],
];
const FILTERS = [["all", "All"], ...MARKS, ["none", "Not marked"]] as const;
type Filter = (typeof FILTERS)[number][0];

const PLAIN: TimeFormat = { milli: false, format: "h" };
const seconds = (ms: number) => formatSingle(ms, PLAIN);
const tenths = (ms: number) => (ms / 1000).toFixed(1);

function MarkButtons(props: { label: string; is: (mark: Mark) => boolean; onMark: (mark: Mark) => void }) {
  return (
    <div className="cm-train-choice" role="group" aria-label={props.label}>
      {MARKS.map(([mark, label]) => (
        <button key={mark} type="button" aria-pressed={props.is(mark)} onClick={() => props.onMark(mark)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function CaseRow(props: {
  one: TrainingCase;
  time: CaseTime | undefined;
  mark: Mark | undefined;
  picked: boolean;
  onPick: () => void;
}) {
  const { one, time, mark, picked } = props;
  return (
    <button type="button" className="cm-train-case" aria-pressed={picked} onClick={props.onPick}>
      <span className="cm-train-tick" aria-hidden="true" />
      <CasePicture of={one} />
      <span className="cm-train-name">
        <b>{one.key}</b>{" "}
        <span>{time ? `look ${tenths(time.look)}, turn ${tenths(time.turn)}` : "not in your solves yet"}</span>
      </span>{" "}
      <span className="cm-train-side">
        {time && <span>{seconds(time.look + time.turn)}</span>} {mark && <span className="cm-train-mark">{mark}</span>}
      </span>
    </button>
  );
}

export function TrainList(props: {
  training: Training;
  times: CaseTimes;
  slowest: readonly TrainingCase[];
  style: CSSProperties | undefined;
  onList: (list: ListName) => void;
  onPick: (picked: readonly CaseKey[]) => void;
  onCrossLength: (length: CrossLength) => void;
  onMark: (keys: readonly CaseKey[], mark: Mark) => void;
}) {
  const { training, times, slowest, onPick } = props;
  const { list, picked, marks } = training;
  const [filter, setFilter] = useState<Filter>("all");
  const listed = list === "slowest" ? slowest : CASES.filter(({ set }) => set === list);
  const cases = listed.filter(({ key }) => filter === "all" || (marks[key] ?? "none") === filter);
  const keys = cases.map(({ key }) => key);
  return (
    <aside className="cm-train-list cm-board" aria-label="What to train" style={props.style}>
      <div className="cm-train-lists">
        {LIST_NAMES.map(([name, label]) => (
          <button key={name} type="button" aria-pressed={list === name} onClick={() => props.onList(name)}>
            <span>{label}</span>{" "}
            {name !== "slowest" && name !== "cross" && <span>{CASES.filter(({ set }) => set === name).length}</span>}
          </button>
        ))}
      </div>
      {list === "cross" ? (
        <div className="cm-train-cross">
          <b>Longest cross</b>
          <div className="cm-train-choice" role="group" aria-label="Longest cross">
            {CROSS_LENGTHS.map((length) => (
              <button
                key={length}
                type="button"
                aria-pressed={training.crossLength === length}
                onClick={() => props.onCrossLength(length)}
              >
                {length}
              </button>
            ))}
          </div>
          <p>
            The white cross of each scramble takes this many turns or fewer. After your try you see the shortest one.
          </p>
        </div>
      ) : (
        <>
          <div className="cm-train-tools">
            <div className="cm-train-choice" role="group" aria-label="Show">
              {FILTERS.map(([name, label]) => (
                <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="cm-train-count">
              <span role="status">
                {picked.length} {picked.length === 1 ? "case" : "cases"} picked
              </span>
              <button type="button" onClick={() => onPick([...new Set([...picked, ...keys])])}>
                All
              </button>
              <button type="button" onClick={() => onPick([])}>
                None
              </button>
            </div>
            {picked.length > 0 && (
              <div className="cm-train-count">
                <span>Mark {picked.length === 1 ? "it" : "them"}</span>
                <MarkButtons
                  label="Mark the picked cases"
                  is={(mark) => picked.every((key) => marks[key] === mark)}
                  onMark={(mark) => props.onMark(picked, mark)}
                />
              </div>
            )}
          </div>
          <div className="cm-train-cases">
            {cases.map((one) => (
              <CaseRow
                key={one.key}
                one={one}
                time={times.get(one.key)}
                mark={marks[one.key]}
                picked={picked.includes(one.key)}
                onPick={() =>
                  onPick(picked.includes(one.key) ? picked.filter((key) => key !== one.key) : [...picked, one.key])
                }
              />
            ))}
            {cases.length === 0 && (
              <p>
                {listed.length === 0
                  ? "No solve has been analysed yet, so there is nothing to compare. Pick cases from the other lists."
                  : "No case here has this mark."}
              </p>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

const movesTitle = (key: CaseKey) => (key === CROSS ? "Shortest cross" : "Moves");

function Shown({ name, moves }: { name: CaseKey; moves: string | null }) {
  const one = caseFor(name);
  return (
    <>
      <div className="cm-train-shown">
        {one && <CasePicture of={one} />}
        <h2>{name}</h2>
      </div>
      {moves !== null && (
        <dl>
          <dt>{movesTitle(name)}</dt>
          <dd>{moves}</dd>
        </dl>
      )}
    </>
  );
}

function Result({ attempt, inSolves }: { attempt: Attempt; inSolves: CaseTime | undefined }) {
  const { seen } = attempt;
  if (seen.kind === "reading") return <p role="status">Reading your turns…</p>;
  if (seen.kind === "unread") return <p role="status">{seen.reason}</p>;
  const comparison = compared(attempt, inSolves);
  return (
    <dl className="cm-train-result">
      {seen.kind === "read" && (
        <>
          <dt>Yours</dt>
          <dd>{seen.moves.join(" ")}</dd>
        </>
      )}
      <dt>{seen.kind === "read" ? "Turning" : "Whole time"}</dt>
      <dd>
        {seconds(seen.kind === "read" ? seen.turn : attempt.ms)}
        {comparison && (
          <b className={comparison.difference > 0 ? "cm-slower" : "cm-faster"}>
            {formatDiff(comparison.difference, PLAIN)}
          </b>
        )}
      </dd>
      <dt>In solves</dt>
      <dd>{inSolves ? `${seconds(inSolves.turn)} turning, average of ${inSolves.count}` : "not met yet"}</dd>
    </dl>
  );
}

export function TrainPanel(props: {
  task: { key: CaseKey; moves: string } | null;
  shown: { case: boolean; moves: boolean };
  last: Attempt | null;
  times: CaseTimes;
  marks: Marks;
  style: CSSProperties | undefined;
  onShowCase: () => void;
  onShowMoves: () => void;
  onAgain: () => void;
  onMark: (keys: readonly CaseKey[], mark: Mark) => void;
}) {
  const { task, shown, last } = props;
  const marksFor = (key: CaseKey) =>
    key === CROSS ? null : (
      <MarkButtons
        label={`Mark ${key}`}
        is={(mark) => props.marks[key] === mark}
        onMark={(mark) => props.onMark([key], mark)}
      />
    );
  return (
    <aside className="cm-train-panel cm-board" aria-label="This case" style={props.style}>
      <section aria-label="Next try">
        {task && shown.case && <Shown name={task.key} moves={shown.moves ? task.moves : null} />}
        <div className="cm-train-reveal">
          {!shown.case && task?.key !== CROSS && (
            <button type="button" disabled={!task} onClick={props.onShowCase}>
              Show the case
            </button>
          )}
          {!shown.moves && (
            <button type="button" disabled={!task} onClick={props.onShowMoves}>
              {task?.key === CROSS ? "Show the shortest cross" : "Show the moves"}
            </button>
          )}
        </div>
        {task && shown.case && marksFor(task.key)}
      </section>
      {last && !shown.case && (
        <section aria-label="Last try">
          <Shown name={last.key} moves={last.moves} />
          <Result attempt={last} inSolves={props.times.get(last.key)} />
          <div className="cm-train-after">
            {marksFor(last.key)}
            <button type="button" onClick={props.onAgain}>
              Same again
            </button>
          </div>
        </section>
      )}
    </aside>
  );
}
