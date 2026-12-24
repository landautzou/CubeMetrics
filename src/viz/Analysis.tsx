import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import type { AnalysisRecord, CaseKey, ReadStats, StepRecord } from "../storage/solveStore";
import type { StepName } from "../tracking/steps";
import { invertMoves, parseMoves, type Face } from "../cube/moves";
import {
  costliest,
  isSeen,
  pace,
  pauses,
  stepCosts,
  turnsSeen,
  type Pause,
  type StepCost,
  type UndoneRun,
} from "../analysis/stepCost";
import { Cube3D, type Demo, type ShowCube } from "./Cube3D";

export interface AnalysisProps {
  record: AnalysisRecord | null;
  history: readonly AnalysisRecord[];
  scramble: string;
  video: string | null;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  showCube: ShowCube;
  onReadings?: (() => void) | null;
  onDownloadVideo?: (() => void) | null;
}

const SLOW_FPS = 25;
const STALL_MS = 500;

function advice(read: ReadStats): string[] {
  const fps = read.seconds > 0 ? read.frames / read.seconds : 0;
  const tips: string[] = [];
  if (fps < SLOW_FPS)
    tips.push(
      `The camera sent fewer than ${SLOW_FPS} frames a second. Close programs that use the camera or graphics card, or pick a lower resolution.`,
    );
  if (read.read < read.frames / 2)
    tips.push(
      `The reader skipped ${read.frames - read.read} of the camera's frames because the computer was busy. Close games and other programs that use the graphics card.`,
    );
  if (read.longestGapMs > STALL_MS)
    tips.push(`The camera stopped for ${(read.longestGapMs / 1000).toFixed(1)} s during the solve.`);
  if (read.read > 0 && read.seen < read.read / 2)
    tips.push("The cube was out of view or too small for most of the solve. Run the camera check in Analysis setup.");
  return tips;
}

function Failure(props: { record: AnalysisRecord; onReadings: (() => void) | null }) {
  const { reason, read } = props.record;
  return (
    <div className="cm-failure" role="status" aria-label="Not analysed">
      <p>{reason}</p>
      {read !== null && (
        <p>
          The camera gave {read.frames} frames in {read.seconds.toFixed(1)} s (
          {read.seconds > 0 ? Math.round(read.frames / read.seconds) : 0} a second). The reader read {read.read} of them
          and saw the cube in {read.seen}.
        </p>
      )}
      {read !== null && advice(read).map((tip) => <p key={tip}>{tip}</p>)}
      {props.onReadings && (
        <button type="button" onClick={props.onReadings}>
          Download readings
        </button>
      )}
    </div>
  );
}

export const STEPS: Record<StepName, { title: string; short: string }> = {
  cross: { title: "Cross", short: "Cross" },
  "pair 1": { title: "Pair 1", short: "P1" },
  "pair 2": { title: "Pair 2", short: "P2" },
  "pair 3": { title: "Pair 3", short: "P3" },
  "pair 4": { title: "Pair 4", short: "P4" },
  edges: { title: "OLL edges", short: "EO" },
  oll: { title: "OLL", short: "OLL" },
  corners: { title: "PLL corners", short: "CP" },
  pll: { title: "PLL", short: "PLL" },
};

const CASE_TITLES: [RegExp, (part: string) => string][] = [
  [/^OCLL (.+)$/, (part) => `OLL corners ${part}`],
  [/^EO (.+)$/, (part) => `OLL edges (${part})`],
  [/^CPLL (.+)$/, (part) => `PLL corners (${part})`],
  [/^EPLL (.+)$/, (part) => `PLL edges (${part} perm)`],
  [/^PLL (?!skip$)(.+)$/, (part) => `PLL ${part} perm`],
];

function caseTitle(key: CaseKey): string {
  for (const [pattern, title] of CASE_TITLES) {
    const found = pattern.exec(key);
    if (found) return title(found[1]!);
  }
  return key;
}

const isPair = (name: StepName) => name.startsWith("pair");

export function stepTitle(step: StepRecord): string {
  if (step.case === null) return STEPS[step.name].title;
  return isPair(step.name) ? `${STEPS[step.name].title} ${step.case}` : caseTitle(step.case);
}

const kind = (name: StepName) => (isPair(name) ? "pair" : name);

function averageKey(name: StepName, key: CaseKey | null): string | null {
  if (name === "cross") return "cross";
  return key === null ? null : `${kind(name)} ${key}`;
}

const WHOLE_KIND: Partial<Record<StepName, StepName>> = { edges: "oll", corners: "pll" };

interface Sum {
  look: number;
  turn: number;
  count: number;
}

function averages(history: readonly AnalysisRecord[], before: number): Map<string, Sum> {
  const sums = new Map<string, Sum>();
  for (const solve of history) {
    if (solve.solveStart >= before) continue;
    for (const step of solve.steps) {
      const key = averageKey(step.name, step.case);
      if (key === null) continue;
      const sum = sums.get(key) ?? { look: 0, turn: 0, count: 0 };
      sum.look += step.first - step.start;
      sum.turn += step.end - step.first;
      sum.count++;
      sums.set(key, sum);
    }
  }
  return sums;
}

export const seconds = (ms: number) => (ms / 1000).toFixed(2);
const tenths = (ms: number) => (ms / 1000).toFixed(1);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const averageText = ({ look, turn, count }: Sum) =>
  `average: look: ${seconds(look / count)}, turn ${seconds(turn / count)} (${plural(count, "solve")})`;

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const beforeText = ({ before, nth, of }: Pause) =>
  of === 1 ? `before ${before}` : `before the ${ORDINALS[nth - 1] ?? `${nth}th`} ${before}`;
const pauseWhere = (pause: Pause, step: StepRecord) =>
  pause.startsStep ? `Start of ${STEPS[step.name].title}` : `${STEPS[step.name].title}, ${beforeText(pause)}`;
const runText = ({ moves, net }: UndoneRun) => `${moves.join(" ")} ${net === null ? "cancel" : `is one ${net}`}`;

const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const TO_TOP: Record<Face, string> = { U: "", D: "z2", F: "x", B: "x'", R: "z'", L: "z" };

const LABEL_AT = 3;
const TIME_AT = 5;

export function StepBoxes(props: {
  steps: readonly StepRecord[];
  picked: number | null;
  place: (at: number) => number;
  onPick: (index: number) => void;
}) {
  return (
    <div className="cm-split-row">
      {props.steps.map((s, i) => {
        const left = props.place(s.start);
        const width = props.place(s.end) - left;
        const time = seconds(s.end - s.start);
        return (
          <button
            key={i}
            type="button"
            className="cm-split"
            aria-pressed={i === props.picked}
            aria-label={`${STEPS[s.name].title} ${time} s`}
            title={`${stepTitle(s)} ${time} s`}
            style={{ left: `${left}%`, width: `${width}%` }}
            onClick={() => props.onPick(i)}
          >
            {width >= LABEL_AT && <span className="cm-split-name">{STEPS[s.name].short}</span>}
            {width >= TIME_AT && <span className="cm-split-time">{time}</span>}
          </button>
        );
      })}
    </div>
  );
}

const W = 760;
const LEFT = 30;
const RIGHT = 8;
const TOP = 12;
const BOTTOM = 144;
const H = 166;
const PAUSE_TOP = 3;
const PAUSE_HEIGHT = 5;
const SIGMA = 400;
const SAMPLE = 20;
const KICK = 500;

const isTurn = (move: string) => !/^[xyz]/.test(move);

type Sample = readonly [at: number, speed: number];

export function speedSamples(record: AnalysisRecord, from: number, to: number, every: number): Sample[][] {
  const turns = turnsSeen(record);
  const runs: Sample[][] = [[]];
  for (let at = from; at <= to; at += every) {
    if (isSeen(at, record.gaps)) runs.at(-1)!.push([at, speed(turns, at)]);
    else if (runs.at(-1)!.length > 0) runs.push([]);
  }
  return runs;
}

export const speedLine = (runs: readonly Sample[][], x: (at: number) => number, y: (speed: number) => number) =>
  runs.flatMap((run) => run.map(([at, v], i) => `${i ? "L" : "M"}${x(at).toFixed(1)} ${y(v).toFixed(1)}`)).join(" ");

function speed(turns: readonly number[], at: number): number {
  let sum = 0;
  for (const t of turns) {
    const d = (at - t) / SIGMA;
    if (d > -4 && d < 4) sum += Math.exp(-0.5 * d * d);
  }
  return (sum / (SIGMA * Math.sqrt(2 * Math.PI))) * 1000;
}

function Graph(props: {
  record: AnalysisRecord;
  average: number;
  pauses: readonly Pause[];
  picked: number | null;
  now: number | null;
  onSeek: (at: number) => void;
  onPick: (index: number) => void;
}) {
  const { record, average, picked, now, onSeek } = props;
  const [hover, setHover] = useState<number | null>(null);
  const shape = useMemo(() => {
    const { moves, steps } = record;
    const t0 = Math.min(0, moves[0]?.at ?? 0, steps[0]?.start ?? 0);
    const end = Math.max(record.ms, moves.at(-1)?.at ?? 0, steps.at(-1)?.end ?? 0);
    const t1 = end > t0 ? end : t0 + 1000;
    const turns = turnsSeen(record);
    const samples = speedSamples(record, t0, t1, SAMPLE);
    const peak = Math.max(average, ...samples.flat().map(([, v]) => v));
    const gap = peak > 10 ? 5 : 2;
    const top = Math.max(4, Math.ceil(peak / gap) * gap);
    return { t0, t1, turns, samples, top, gap };
  }, [record, average]);
  const { t0, t1, samples, top, gap, turns } = shape;
  const x = (t: number) => LEFT + ((t - t0) / (t1 - t0)) * (W - LEFT - RIGHT);
  const y = (v: number) => BOTTOM - (v / top) * (BOTTOM - TOP);
  const clampX = (value: number) => Math.min(W - RIGHT, Math.max(LEFT, value));
  const timeAt = (clientX: number, svg: SVGSVGElement) => {
    const box = svg.getBoundingClientRect();
    const at = t0 + ((((clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT)) * (t1 - t0);
    return Math.round(Math.min(t1, Math.max(t0, at)));
  };
  const line = speedLine(samples, x, y);
  const yTicks = Array.from({ length: top / gap + 1 }, (_, i) => i * gap);
  const every = t1 - t0 > 12_000 ? 2000 : 1000;
  const xTicks = Array.from(
    { length: Math.floor(t1 / every) - Math.ceil(t0 / every) + 1 },
    (_, i) => (Math.ceil(t0 / every) + i) * every,
  );
  const step = picked === null ? null : record.steps[picked]!;
  const hovered = hover === null ? null : record.steps.find((s) => hover >= s.start && hover <= s.end);
  const pointer = (e: ReactPointerEvent<SVGSVGElement>) => setHover(timeAt(e.clientX, e.currentTarget));
  return (
    <div className="cm-graph">
      {record.steps.length > 0 && (
        <div
          className="cm-graph-steps"
          style={{ paddingLeft: `${(LEFT / W) * 100}%`, paddingRight: `${(RIGHT / W) * 100}%` }}
        >
          <StepBoxes
            steps={record.steps}
            picked={picked}
            place={(t) => ((t - t0) / (t1 - t0)) * 100}
            onPick={props.onPick}
          />
        </div>
      )}
      <div className="cm-graph-plot">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="slider"
          aria-label="Turns per second"
          aria-valuemin={t0 / 1000}
          aria-valuemax={t1 / 1000}
          aria-valuenow={now === null ? undefined : now / 1000}
          aria-valuetext={now === null ? undefined : `${seconds(now)} s`}
          tabIndex={0}
          onPointerMove={pointer}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => onSeek(timeAt(e.clientX, e.currentTarget))}
          onKeyDown={(e) => {
            if (now === null || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
            e.preventDefault();
            onSeek(Math.min(t1, Math.max(t0, now + (e.key === "ArrowLeft" ? -KICK : KICK))));
          }}
        >
          {step && (
            <rect
              data-testid="picked"
              className="cm-graph-picked"
              x={x(step.start)}
              y={TOP}
              width={x(step.end) - x(step.start)}
              height={BOTTOM - TOP}
            />
          )}
          {yTicks.map((v) => (
            <g key={v} className="cm-grid">
              <line x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} />
              <text x={LEFT - 5} y={y(v) + 3.5} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t} className="cm-axis" x={x(t)} y={H - 3} textAnchor="middle">
              {t / 1000}s
            </text>
          ))}
          {record.steps.slice(1).map((s, i) => (
            <line key={i} data-edge="" className="cm-graph-edge" x1={x(s.start)} x2={x(s.start)} y1={TOP} y2={BOTTOM} />
          ))}
          <line
            data-testid="average"
            className="cm-graph-average"
            x1={LEFT}
            x2={W - RIGHT}
            y1={y(average)}
            y2={y(average)}
          />
          {props.pauses.map((p) => (
            <rect
              key={p.at}
              data-testid="pause"
              className="cm-graph-pause"
              x={x(p.at)}
              y={PAUSE_TOP}
              width={x(p.at + p.ms) - x(p.at)}
              height={PAUSE_HEIGHT}
            />
          ))}
          {record.moves.map((m, i) => (
            <line
              key={i}
              data-testid="move"
              className={isTurn(m.move) ? "cm-move" : "cm-move cm-rotation"}
              x1={x(m.at)}
              x2={x(m.at)}
              y1={BOTTOM + 1}
              y2={BOTTOM + 8}
            />
          ))}
          <path className="cm-speed" d={line} />
          {hover !== null && <line className="cm-crosshair" x1={x(hover)} x2={x(hover)} y1={TOP} y2={BOTTOM} />}
          {now !== null && (
            <line
              data-testid="playhead"
              className="cm-playhead"
              x1={clampX(x(now))}
              x2={clampX(x(now))}
              y1={TOP - 2}
              y2={BOTTOM + 8}
            />
          )}
        </svg>
        {hover !== null && (
          <div role="tooltip" className="cm-graph-tip" style={{ left: `${(x(hover) / W) * 100}%` }}>
            <strong>{seconds(hover)} s</strong>{" "}
            {isSeen(hover, record.gaps) ? `${speed(turns, hover).toFixed(1)} turns/s` : "not seen"}
            {hovered && <> · {stepTitle(hovered)}</>}
          </div>
        )}
      </div>
      <p className="cm-graph-note">
        turns per second, averaged over about a second · dashed: the solve&apos;s average · bars along the top: held
        still
      </p>
    </div>
  );
}

function FixFirst(props: {
  steps: readonly StepRecord[];
  costs: readonly StepCost[];
  picked: number | null;
  still: number;
  undone: number;
  onPick: (index: number) => void;
  onStill: () => void;
  onUndone: () => void;
}) {
  const worst = props.costs
    .filter((cost) => tenths(cost.cost) !== "0.0")
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3);
  if (worst.length === 0 && props.still === 0 && props.undone === 0) return null;
  return (
    <div className="cm-fix" role="group" aria-label="Fix first">
      <span className="cm-fix-label">Fix first</span>
      {worst.map((cost) => (
        <button
          key={cost.index}
          type="button"
          aria-pressed={cost.index === props.picked}
          onClick={() => props.onPick(cost.index)}
        >
          {`${STEPS[props.steps[cost.index]!.name].title} \u2212${tenths(cost.cost)} s`}
        </button>
      ))}
      {props.still > 0 && (
        <button type="button" onClick={props.onStill}>
          Holding still {tenths(props.still)} s
        </button>
      )}
      {props.undone > 0 && (
        <button type="button" onClick={props.onUndone}>
          Undone turns {props.undone}
        </button>
      )}
    </div>
  );
}

function StepPanel(props: { step: StepRecord; cost: StepCost; pauses: readonly Pause[]; sums: Map<string, Sum> }) {
  const { step, cost, sums } = props;
  const rotations = cost.moves.length - cost.turns;
  const held = props.pauses
    .filter((pause) => !pause.startsStep)
    .reduce<Pause | null>((longest, pause) => (longest === null || pause.ms > longest.ms ? pause : longest), null);
  const key = averageKey(step.name, step.case);
  const average = key === null ? undefined : sums.get(key);
  const wholeKind = WHOLE_KIND[step.name];
  const whole = wholeKind && step.whole !== null ? sums.get(`${wholeKind} ${step.whole}`) : undefined;
  const atPace = cost.turns > 0 ? (cost.turn / cost.turns) * (cost.turns - cost.extraTurns) : 0;
  return (
    <section className="cm-step-panel" aria-label="Picked step">
      <h3>
        <span>{stepTitle(step)}</span> <span>{seconds(step.end - step.start)}</span>
      </h3>
      <dl>
        <dt>Look</dt>
        <dd>{seconds(cost.look)}</dd>
        <dt>Turning</dt>
        <dd>
          {seconds(cost.turn)} · {plural(cost.turns, "turn")}
          {rotations > 0 && `, ${plural(rotations, "rotation")}`}
        </dd>
        <dt>Held still</dt>
        <dd>{held ? `${seconds(held.ms)} ${beforeText(held)}` : "none"}</dd>
        <dt>Undone</dt>
        <dd>{cost.undone.length > 0 ? cost.undone.map(runText).join(" · ") : "none"}</dd>
      </dl>
      <dl className="cm-step-moves">
        <dt>You</dt>
        <dd>{cost.moves.join(" ") || "none"}</dd>
        {cost.alg !== null && (
          <>
            <dt>J Perm</dt>
            <dd>{cost.alg}</dd>
          </>
        )}
      </dl>
      {cost.alg !== null && cost.extraTurns > 0 && (
        <p>
          At your pace: {tenths(atPace)} instead of {tenths(cost.turn)}, {tenths(cost.turn - atPace)} s faster
        </p>
      )}
      {average && <p className="cm-step-average">{averageText(average)}</p>}
      {whole && (
        <p className="cm-step-average">
          one-look {caseTitle(step.whole!)} {averageText(whole)}
        </p>
      )}
    </section>
  );
}

function Lists(props: {
  steps: readonly StepRecord[];
  costs: readonly StepCost[];
  pauses: readonly Pause[];
  still: number;
  undone: number;
  stillRef: RefObject<HTMLElement | null>;
  undoneRef: RefObject<HTMLElement | null>;
}) {
  const longest = [...props.pauses].sort((a, b) => b.ms - a.ms);
  const runs = props.costs
    .flatMap((cost) => cost.undone.map((run) => ({ step: props.steps[cost.index]!, run })))
    .sort((a, b) => b.run.extra - a.run.extra);
  return (
    <div className="cm-lists">
      <section ref={props.stillRef} className="cm-list" aria-label="Holding still">
        <h3>
          <span>Holding still</span> <span>{tenths(props.still)} s</span>
        </h3>
        {longest.length > 0 ? (
          <ol>
            {longest.map((pause) => (
              <li key={pause.at}>
                <b>{seconds(pause.ms)}</b> <span>{pauseWhere(pause, props.steps[pause.step]!)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>none</p>
        )}
      </section>
      <section ref={props.undoneRef} className="cm-list" aria-label="Turns that undid each other">
        <h3>
          <span>Turns that undid each other</span> <span>{props.undone}</span>
        </h3>
        {runs.length > 0 ? (
          <ol>
            {runs.map(({ step, run }, i) => (
              <li key={i}>
                <b>{STEPS[step.name].title}</b> <span>{runText(run)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>none</p>
        )}
      </section>
    </div>
  );
}

type Playing = Demo & { whose: "yours" | "jperm" };

const reveal = (list: RefObject<HTMLElement | null>) =>
  list.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });

export function Analysis(props: AnalysisProps) {
  const { record, history, video } = props;
  const scramble = record?.start ?? props.scramble;
  const player = useRef<HTMLVideoElement>(null);
  const stillList = useRef<HTMLElement>(null);
  const undoneList = useRef<HTMLElement>(null);
  const offset = record?.videoStart ?? 0;
  const [now, setNow] = useState<number | null>(null);
  const [attached, setAttached] = useState<string | null>(null);
  const [videoHidden, setVideoHidden] = useState(false);
  const [cubeHidden, setCubeHidden] = useState(false);
  const [demo, setDemo] = useState<Playing | null>(null);
  const [choice, setChoice] = useState<{ id: number; step: number } | null>(null);
  const [replay, setReplay] = useState<{ id: number; from: number; at: number } | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const sums = useMemo(
    () => (record ? averages(history, record.solveStart) : new Map<string, Sum>()),
    [history, record],
  );
  const costs = useMemo(() => (record ? stepCosts(record, props.algorithms) : []), [record, props.algorithms]);
  const held = useMemo(() => (record ? pauses(record) : []), [record]);
  const rate = useMemo(() => (record ? pace(record) : null), [record]);
  const picked = record !== null && choice?.id === record.id ? choice.step : costliest(costs);
  const shown = now ?? 0;
  const end = record ? Math.max(record.ms, record.moves.at(-1)?.at ?? 0) : 0;
  const replaying = record !== null && replay?.id === record.id;
  const moves = useMemo(
    () => (record ? [...record.hold, ...record.moves.filter((m) => m.at <= shown).map((m) => m.move)] : []),
    [record, shown],
  );

  useEffect(() => {
    const element = player.current;
    if (!element) return;
    let frame = 0;
    const sync = () => setNow(Math.round(element.currentTime * 1000 + offset));
    const tick = () => {
      sync();
      if (!element.paused && !element.ended) frame = requestAnimationFrame(tick);
    };
    const play = () => {
      setDemo(null);
      setVideoPlaying(true);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const stopped = () => setVideoPlaying(false);
    const seeked = () => {
      setDemo(null);
      sync();
    };
    sync();
    element.addEventListener("timeupdate", sync);
    element.addEventListener("seeked", seeked);
    element.addEventListener("play", play);
    element.addEventListener("pause", stopped);
    element.addEventListener("ended", stopped);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("timeupdate", sync);
      element.removeEventListener("seeked", seeked);
      element.removeEventListener("play", play);
      element.removeEventListener("pause", stopped);
      element.removeEventListener("ended", stopped);
    };
  }, [video, offset]);

  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setAttached(video));
    });
    return () => cancelAnimationFrame(frame);
  }, [video]);

  useEffect(() => {
    if (!replaying || !replay) return;
    let frame = 0;
    const tick = () => {
      const at = replay.from + performance.now() - replay.at;
      if (at >= end) {
        setNow(end);
        setReplay(null);
        return;
      }
      setNow(Math.round(at));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [replaying, replay, end]);

  const seek = (at: number) => {
    setDemo(null);
    if (replaying) setReplay({ id: record.id, from: at, at: performance.now() });
    const element = player.current;
    if (element) element.currentTime = Math.max(0, (at - offset) / 1000);
    setNow(at);
  };
  const pick = (index: number) => {
    setDemo(null);
    if (record) setChoice({ id: record.id, step: index });
  };
  const playOnCube = (playing: Playing) => {
    player.current?.pause();
    setReplay(null);
    setDemo(playing);
  };
  const wholeSolve = () => {
    if (!record) return;
    setDemo(null);
    const from = now === null || now >= end ? 0 : now;
    const element = player.current;
    if (element) {
      if (!element.paused) return element.pause();
      if (from === 0) element.currentTime = Math.max(0, -offset / 1000);
      return void element.play().catch(() => {});
    }
    if (replaying) return setReplay(null);
    setNow(from);
    setReplay({ id: record.id, from, at: performance.now() });
  };
  const drawn = record !== null && rate !== null && (record.moves.length > 0 || record.steps.length > 0);
  const step = record === null || picked === null ? null : record.steps[picked]!;
  const cost = picked === null ? null : costs[picked]!;
  const still = held.reduce((sum, pause) => sum + pause.ms, 0);
  const undone = costs.reduce((sum, c) => sum + c.undone.reduce((runs, run) => runs + run.extra, 0), 0);

  const playYours = () => {
    if (!record || !cost) return;
    const before = costs.slice(0, cost.index).flatMap((c) => c.moves);
    playOnCube({
      whose: "yours",
      setup: [scramble, ...record.hold, ...before].filter(Boolean).join(" "),
      alg: cost.moves.join(" "),
    });
  };
  const playJPerm = () => {
    if (!cost?.alg) return;
    const top = record?.colour ? TO_TOP[OPPOSITE[record.colour]] : "";
    playOnCube({
      whose: "jperm",
      setup: [top, ...invertMoves(parseMoves(cost.alg))].filter(Boolean).join(" "),
      alg: cost.alg,
    });
  };

  return (
    <div className="cm-analysis">
      {video !== null && (
        <div className="cm-video-column">
          <video
            ref={player}
            className="cm-solve-player"
            src={attached === video ? video : undefined}
            hidden={videoHidden}
            controls
            muted
            playsInline
            preload="auto"
          />
          <div className="cm-video-buttons">
            {props.onDownloadVideo && (
              <button type="button" onClick={props.onDownloadVideo}>
                Download video
              </button>
            )}
            <button type="button" onClick={() => setVideoHidden((was) => !was)}>
              {videoHidden ? "Show video" : "Hide video"}
            </button>
          </div>
        </div>
      )}
      {record?.outcome === "failed" && <Failure record={record} onReadings={props.onReadings ?? null} />}
      {record?.start !== undefined && (
        <p role="note" className="cm-start-note">
          {record.gaps?.[0]?.from === 0
            ? "The start of this solve was not seen, so it is analysed from the first step the camera saw in full."
            : "The cube did not match this scramble when the solve started, so the solve is analysed from the state the camera saw."}
        </p>
      )}
      {record?.gaps && (
        <p role="note" className="cm-start-note">
          Not seen: {record.gaps.map(({ from, to }) => `${tenths(from)} to ${tenths(to)} s`).join(", ")}
        </p>
      )}
      {drawn && (
        <>
          <FixFirst
            steps={record.steps}
            costs={costs}
            picked={picked}
            still={still}
            undone={undone}
            onPick={pick}
            onStill={() => reveal(stillList)}
            onUndone={() => reveal(undoneList)}
          />
          <div className="cm-graph-card">
            <div className="cm-pace">
              <span>
                <b>{rate.perSecond.toFixed(1)}</b> turns a second
              </span>
              <span>
                <b>{rate.rotations}</b> {rate.rotations === 1 ? "rotation" : "rotations"}
              </span>
            </div>
            <Graph
              record={record}
              average={rate.perSecond}
              pauses={held}
              picked={picked}
              now={now}
              onSeek={seek}
              onPick={(index) => {
                pick(index);
                seek(record.steps[index]!.start);
              }}
            />
          </div>
          <div className="cm-panels">
            <div className="cm-cube-panel">
              {!cubeHidden && (
                <>
                  <Cube3D show={props.showCube} setup={scramble} moves={moves} demo={demo} label="Solve cube" />
                  <div className="cm-cube-plays">
                    <button
                      type="button"
                      aria-pressed={video === null ? replaying : videoPlaying}
                      disabled={record.moves.length === 0}
                      onClick={wholeSolve}
                    >
                      Whole solve
                    </button>
                    <button
                      type="button"
                      aria-pressed={demo?.whose === "yours"}
                      disabled={!cost || cost.moves.length === 0}
                      onClick={playYours}
                    >
                      Yours
                    </button>
                    <button
                      type="button"
                      aria-pressed={demo?.whose === "jperm"}
                      disabled={!cost?.alg}
                      onClick={playJPerm}
                    >
                      J Perm&apos;s
                    </button>
                  </div>
                </>
              )}
              <button
                type="button"
                className="cm-cube-hide"
                onClick={() => {
                  setDemo(null);
                  setReplay(null);
                  setCubeHidden((was) => !was);
                }}
              >
                {cubeHidden ? "Show cube" : "Hide cube"}
              </button>
            </div>
            {step && cost && (
              <StepPanel step={step} cost={cost} pauses={held.filter((p) => p.step === picked)} sums={sums} />
            )}
          </div>
          {record.steps.length > 0 && (
            <Lists
              steps={record.steps}
              costs={costs}
              pauses={held}
              still={still}
              undone={undone}
              stillRef={stillList}
              undoneRef={undoneList}
            />
          )}
        </>
      )}
    </div>
  );
}
