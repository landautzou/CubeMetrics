import { useState, type CSSProperties, type ReactNode } from "react";
import { formatSingle } from "../stats/format";
import type { CaseKey } from "../storage/solveStore";
import type { TrainingCase } from "../training/cases";
import {
  CROSS_LENGTHS,
  casesIn,
  type CaseTime,
  type CaseTimes,
  type CrossLength,
  type ListName,
  type Mark,
  type Training,
} from "../training/progress";
import { CasePicture } from "./CasePicture";
import { PracticeIcon } from "./PracticeIcon";

const TABS: readonly [ListName, string][] = [
  ["slowest", "Slowest"],
  ["PLL", "PLL"],
  ["OLL", "OLL"],
  ["F2L", "F2L"],
  ["cross", "Cross"],
];
const HEADINGS: Record<ListName, string> = {
  slowest: "Slowest for you",
  PLL: "PLL",
  OLL: "OLL",
  F2L: "F2L, last pair",
  cross: "Cross",
};
const MARKS: readonly [Mark, string, string][] = [
  ["learning", "Learning", "M12 6C10 5 7 4.5 3 5v13c4-.5 7 0 9 1c2-1 5-1.5 9-1V5c-4-.5-7 0-9 1zM12 6v13"],
  ["known", "Known", "M4 12.5l5.5 5.5L20 7"],
];
const MARK_ALL: readonly [Mark | null, string][] = [
  ["learning", "Learning"],
  ["known", "Known"],
  [null, "No mark"],
];
type Group = Mark | "none";
type Filter = Group | "all";
const FILTERS: readonly [Filter, string][] = [
  ["all", "All"],
  ["learning", "Learning"],
  ["known", "Known"],
  ["none", "Not marked"],
];
const SECTIONS: readonly [Group, string][] = [
  ["learning", "Learning"],
  ["none", "Not marked"],
  ["known", "Known"],
];

const tenths = (ms: number) => (ms / 1000).toFixed(1);
const lookAndTurn = (time: CaseTime | undefined) =>
  time ? `look ${tenths(time.look)}, turn ${tenths(time.turn)}` : "no solves yet";

export interface CaseListProps {
  training: Training;
  times: CaseTimes;
  slowest: readonly TrainingCase[];
  onList: (list: ListName) => void;
  onPick: (picked: readonly CaseKey[]) => void;
  onCrossLength: (length: CrossLength) => void;
  onMark: (keys: readonly CaseKey[], mark: Mark | null) => void;
  onUndo: (() => void) | null;
}

const casesOf = ({ training: { list }, slowest }: CaseListProps) => casesIn(list, slowest);

const toggled = (picked: readonly CaseKey[], key: CaseKey) =>
  picked.includes(key) ? picked.filter((one) => one !== key) : [...picked, key];

export function PracticeRail(props: {
  list: ListName;
  style: CSSProperties | undefined;
  onTimer: () => void;
  onList: (list: ListName) => void;
  onTimes: () => void;
}) {
  return (
    <nav className="cm-rail cm-board" aria-label="Practice" style={props.style}>
      <button type="button" onClick={props.onTimer}>
        <PracticeIcon of="timer" />
        Timer
      </button>
      <hr />
      {TABS.map(([name, label]) => (
        <button
          key={name}
          type="button"
          aria-current={props.list === name ? "page" : undefined}
          onClick={() => props.onList(name)}
        >
          <PracticeIcon of={name} />
          {label}
        </button>
      ))}
      <hr />
      <button type="button" onClick={props.onTimes}>
        <PracticeIcon of="times" />
        My times
      </button>
    </nav>
  );
}

function Picked({ picked, of }: { picked: number; of: number }) {
  return (
    <span role="status">
      {picked > 0 ? (
        <>
          <b>Picked</b> {picked}
        </>
      ) : (
        `None picked: all ${of} come up`
      )}
    </span>
  );
}

function MarkAll({
  shown,
  onMark,
  onUndo,
}: Pick<CaseListProps, "onMark" | "onUndo"> & { shown: readonly TrainingCase[] }) {
  const keys = shown.map(({ key }) => key);
  return (
    <div className="cm-mark-all" role="group" aria-label="Mark all shown">
      <span>Mark all {keys.length}</span>
      {MARK_ALL.map(([mark, word]) => (
        <button
          key={word}
          type="button"
          className="cm-text-button"
          disabled={keys.length === 0}
          onClick={() => onMark(keys, mark)}
        >
          {word}
        </button>
      ))}
      <button type="button" className="cm-text-button" title="Ctrl+Z" disabled={!onUndo} onClick={() => onUndo?.()}>
        Undo
      </button>
    </div>
  );
}

function SelectAll({
  shown,
  of,
  picked,
  onPick,
}: {
  shown: readonly TrainingCase[];
  of: string;
  picked: readonly CaseKey[];
  onPick: (picked: readonly CaseKey[]) => void;
}) {
  const keys = shown.map(({ key }) => key);
  const all = keys.length > 0 && keys.every((key) => picked.includes(key));
  const label = all ? "Clear" : "Select all";
  return (
    <button
      type="button"
      className="cm-text-button"
      aria-label={of ? `${label}, ${of}` : label}
      disabled={keys.length === 0}
      onClick={() => onPick(all ? picked.filter((key) => !keys.includes(key)) : [...new Set([...picked, ...keys])])}
    >
      {label}
    </button>
  );
}

function SizeButton({ label, d, onClick }: { label: string; d: string; onClick: () => void }) {
  return (
    <button type="button" className="cm-size-button" aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} />
      </svg>
    </button>
  );
}

function CaseRow(props: {
  one: TrainingCase;
  time: CaseTime | undefined;
  mark: Mark | undefined;
  picked: boolean;
  onPick: () => void;
  onMark: (mark: Mark) => void;
}) {
  const { one, time, mark, picked } = props;
  return (
    <li className="cm-train-row" data-picked={picked || undefined}>
      <button type="button" className="cm-train-case" aria-pressed={picked} onClick={props.onPick}>
        <CasePicture of={one} />
        <span className="cm-train-name">
          <b>{one.key}</b> <span>{lookAndTurn(time)}</span>
        </span>{" "}
        {time && <span>{formatSingle(time.look + time.turn, { milli: false, format: "h" })}</span>}
      </button>
      {MARKS.map(([name, label, d]) => (
        <button
          key={name}
          type="button"
          className="cm-train-mark"
          aria-label={`${label}: ${one.key}`}
          title={label}
          aria-pressed={mark === name}
          onClick={() => props.onMark(name)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d={d} />
          </svg>
        </button>
      ))}
    </li>
  );
}

function CrossChoice({ length: chosen, onLength }: { length: CrossLength; onLength: (length: CrossLength) => void }) {
  return (
    <div className="cm-train-cross">
      <b>Longest cross</b>
      <div className="cm-train-words" role="group" aria-label="Longest cross">
        {CROSS_LENGTHS.map((length) => (
          <button key={length} type="button" aria-pressed={chosen === length} onClick={() => onLength(length)}>
            {length}
          </button>
        ))}
      </div>
      <p>The white cross of each scramble takes this many turns or fewer. After your try you see the shortest one.</p>
    </div>
  );
}

const NO_TIMES = "No solve has been analysed yet, so there is nothing to compare. Pick cases from the other lists.";

export function CaseList(props: CaseListProps & { style: CSSProperties | undefined; onExpand: () => void }) {
  const { training, times, onPick } = props;
  const { list, picked, marks } = training;
  const [filter, setFilter] = useState<Filter>("all");
  const cases = casesOf(props);
  const has = ({ key }: TrainingCase, wanted: Filter) => wanted === "all" || (marks[key] ?? "none") === wanted;
  const isPicked = ({ key }: TrainingCase) => picked.includes(key);
  const chosen = cases.filter(isPicked);
  const others = cases.filter((one) => !isPicked(one) && has(one, filter));
  const wrap = (content: ReactNode) => (
    <aside className="cm-train-list cm-board" aria-label="What to train" style={props.style}>
      <header>
        <h2>{HEADINGS[list]}</h2>
        {list !== "cross" && (
          <SizeButton
            label="Show the list full screen"
            d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"
            onClick={props.onExpand}
          />
        )}
      </header>
      {content}
    </aside>
  );
  if (list === "cross") return wrap(<CrossChoice length={training.crossLength} onLength={props.onCrossLength} />);
  if (cases.length === 0) return wrap(<p>{NO_TIMES}</p>);
  return wrap(
    <>
      <div className="cm-train-words" role="group" aria-label="Show">
        {FILTERS.map(([name, label]) => (
          <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}>
            {label} <small>{cases.filter((one) => has(one, name)).length}</small>
          </button>
        ))}
      </div>
      <div className="cm-train-picked">
        <Picked picked={chosen.length} of={cases.length} />
        <SelectAll shown={others.length > 0 ? others : chosen} of="" picked={picked} onPick={onPick} />
      </div>
      <MarkAll shown={cases.filter((one) => has(one, filter))} onMark={props.onMark} onUndo={props.onUndo} />
      <ul className="cm-train-cases">
        {[...chosen, ...others].map((one) => (
          <CaseRow
            key={one.key}
            one={one}
            time={times.get(one.key)}
            mark={marks[one.key]}
            picked={isPicked(one)}
            onPick={() => onPick(toggled(picked, one.key))}
            onMark={(mark) => props.onMark([one.key], marks[one.key] === mark ? null : mark)}
          />
        ))}
        {others.length === 0 && filter !== "all" && !chosen.some((one) => has(one, filter)) && (
          <li className="cm-train-none">No case here has this mark.</li>
        )}
      </ul>
    </>,
  );
}

export function CaseBoard(props: CaseListProps & { onShrink: () => void }) {
  const { training, onPick } = props;
  const { list, picked, marks } = training;
  const cases = casesOf(props);
  return (
    <section className="cm-board-full cm-train-list cm-board" role="dialog" aria-label="All cases">
      <header>
        <h2>{HEADINGS[list]}</h2>
        <Picked picked={cases.filter(({ key }) => picked.includes(key)).length} of={cases.length} />
        <MarkAll shown={cases} onMark={props.onMark} onUndo={props.onUndo} />
        <SizeButton
          label="Back to the small list"
          d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"
          onClick={props.onShrink}
        />
      </header>
      <div className="cm-board-sections">
        {cases.length === 0 && <p>{NO_TIMES}</p>}
        {SECTIONS.map(([name, label]) => {
          const inside = cases.filter(({ key }) => (marks[key] ?? "none") === name);
          return (
            cases.length > 0 && (
              <section key={name} aria-label={label}>
                <header>
                  <h3>
                    {label} <span>{inside.length}</span>
                  </h3>
                  <SelectAll shown={inside} of={label} picked={picked} onPick={onPick} />
                </header>
                <ul>
                  {inside.map((one) => (
                    <li key={one.key} data-picked={picked.includes(one.key) || undefined}>
                      <button
                        type="button"
                        className="cm-board-case"
                        aria-pressed={picked.includes(one.key)}
                        onClick={() => onPick(toggled(picked, one.key))}
                      >
                        <span>
                          <span className="cm-train-tick" aria-hidden="true" />
                          {one.key}
                        </span>
                        <CasePicture of={one} />
                      </button>
                      <div className="cm-train-words" role="group" aria-label={`Mark ${one.key}`}>
                        {MARKS.map(([mark, word]) => (
                          <button
                            key={mark}
                            type="button"
                            aria-pressed={mark === name}
                            onClick={() => props.onMark([one.key], mark === name ? null : mark)}
                          >
                            {word}
                          </button>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )
          );
        })}
      </div>
    </section>
  );
}
