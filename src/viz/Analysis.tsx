import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { AnalysisRecord, CaseKey, ReadStats, StepRecord } from "../storage/solveStore";
import type { StepName } from "../tracking/steps";
import type { Penalty } from "../stats/stats";
import {
  costliest,
  firstTurns,
  pace,
  pauses,
  stepCosts,
  type MovesFor,
  type Pause,
  type StepCost,
  type UndoneRun,
} from "../analysis/stepCost";
import { startUnseen } from "../analysis/scrambleMatch";
import { lookAhead } from "../analysis/lookAhead";
import { betterRun, betterTimeline, crossRun, stepsLeft, turnsMade, yoursTimeline } from "../analysis/playback";
import type { Shades } from "../cube/view";
import { ReplayCube, type ShowReplay } from "./ReplayCube";
import { isSeen } from "../analysis/speed";
import { SpeedGraph } from "./SpeedGraph";
import { usePlayback, type Whose } from "./usePlayback";

export interface AnalysisProps {
  record: AnalysisRecord | null;
  history: readonly AnalysisRecord[];
  scramble: string;
  edited?: boolean;
  penalty: Penalty;
  video: string | null;
  videoShown?: boolean;
  onVideoShown?: (shown: boolean) => void;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  movesFor: MovesFor;
  showReplay: ShowReplay;
  onReadings?: (() => void) | null;
  tps: number;
  onTps: (tps: number) => void;
  opensOn?: number | null;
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
    const firsts = firstTurns(solve);
    solve.steps.forEach((step, index) => {
      const key = averageKey(step.name, step.case);
      if (key === null) return;
      const sum = sums.get(key) ?? { look: 0, turn: 0, count: 0 };
      sum.look += firsts[index]! - step.start;
      sum.turn += step.end - firsts[index]!;
      sum.count++;
      sums.set(key, sum);
    });
  }
  return sums;
}

export const seconds = (ms: number) => (ms / 1000).toFixed(2);
const tenths = (ms: number) => (ms / 1000).toFixed(1);
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;
const averageText = ({ look, turn, count }: Sum) =>
  `${seconds(look / count)} recognition, ${seconds(turn / count)} turning`;

const ORDINALS = ["first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
const beforeText = ({ before, nth, of }: Pause) =>
  of === 1 ? `before ${before}` : `before the ${ORDINALS[nth - 1] ?? `${nth}th`} ${before}`;
const pauseWhere = (pause: Pause, step: StepRecord) =>
  pause.startsStep ? `Start of ${STEPS[step.name].title}` : `${STEPS[step.name].title}, ${beforeText(pause)}`;
const runText = ({ moves, net }: UndoneRun) => `${moves.join(" ")} ${net === null ? "cancel" : `is one ${net}`}`;

const stretch = ({ from, to }: { from: number; to: number }) => `${tenths(from)} to ${tenths(to)} s`;
const isTurn = (move: string) => !/^[xyz]/.test(move);

function StepFacts(props: {
  record: AnalysisRecord;
  step: StepRecord;
  cost: StepCost;
  better: readonly string[] | null;
  pauses: readonly Pause[];
  sums: Map<string, Sum>;
}) {
  const { record, step, cost, better, sums } = props;
  const unseen = (record.gaps ?? []).filter((gap) => gap.from < step.end && gap.to > step.start);
  const covered = unseen.length > 0;
  const seen = record.moves
    .filter(({ at }) => at > step.start && at <= step.end && isSeen(at, unseen))
    .map((event) => event.move);
  const held = props.pauses
    .filter((pause) => !pause.startsStep)
    .reduce<Pause | null>((longest, pause) => (longest === null || pause.ms > longest.ms ? pause : longest), null);
  const key = averageKey(step.name, step.case);
  const average = key === null ? undefined : sums.get(key);
  const wholeKind = WHOLE_KIND[step.name];
  const whole = wholeKind && step.whole !== null ? sums.get(`${wholeKind} ${step.whole}`) : undefined;
  return (
    <section className="cm-step" aria-label="Picked step">
      <h3>
        <span>{stepTitle(step)}</span> <span>{seconds(step.end - step.start)}</span>
      </h3>
      <dl>
        <dt>Recognition</dt>
        <dd>{isSeen(step.start + cost.look, record.gaps) ? seconds(cost.look) : "not seen"}</dd>
        <dt>Turning</dt>
        <dd>
          {covered
            ? `${plural(seen.filter(isTurn).length, "turn")} seen`
            : `${seconds(cost.turn)}, ${plural(cost.turns, "turn")}${cost.perSecond === null ? "" : `, ${cost.perSecond.toFixed(1)} TPS`}`}
        </dd>
        <dt>Idle</dt>
        <dd>{held ? `${seconds(held.ms)} ${beforeText(held)}` : covered ? "none seen" : "none"}</dd>
        <dt>Unnecessary</dt>
        <dd>{cost.undone.length > 0 ? cost.undone.map(runText).join(", ") : "none"}</dd>
        {covered && (
          <>
            <dt>Not seen</dt>
            <dd>{unseen.map(stretch).join(", ")}</dd>
          </>
        )}
      </dl>
      <dl>
        <dt>Yours</dt>
        <dd>{covered ? `not seen ${seen.join(" ")}` : cost.moves.join(" ") || "none"}</dd>
        <dt>Better</dt>
        <dd>{better?.join(" ") ?? "none"}</dd>
        {average && (
          <>
            <dt>Average of {average.count}</dt>
            <dd>{averageText(average)}</dd>
          </>
        )}
        {whole && (
          <>
            <dt>One-look</dt>
            <dd>
              {caseTitle(step.whole!)}: {averageText(whole)}, {plural(whole.count, "solve")}
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

function Lists(props: { steps: readonly StepRecord[]; costs: readonly StepCost[]; pauses: readonly Pause[] }) {
  const longest = [...props.pauses].sort((a, b) => b.ms - a.ms);
  const runs = props.costs
    .flatMap((cost) => cost.undone.map((run) => ({ step: props.steps[cost.index]!, run })))
    .sort((a, b) => b.run.extra - a.run.extra);
  return (
    <div className="cm-lists">
      <section aria-label="Idle">
        <h3>
          <span>Idle</span> <span>{tenths(longest.reduce((sum, pause) => sum + pause.ms, 0))} s</span>
        </h3>
        {longest.length > 0 ? (
          <ol>
            {longest.map((pause) => (
              <li key={pause.at}>
                <span>{seconds(pause.ms)}</span> <span>{pauseWhere(pause, props.steps[pause.step]!)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p>none</p>
        )}
      </section>
      <section aria-label="Unnecessary moves">
        <h3>
          <span>Unnecessary moves</span> <span>{runs.reduce((sum, { run }) => sum + run.extra, 0)}</span>
        </h3>
        {runs.length > 0 ? (
          <ol>
            {runs.map(({ step, run }, i) => (
              <li key={i}>
                <span>{STEPS[step.name].title}</span> <span>{runText(run)}</span>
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

const SLOWEST_TPS = 1;
const FASTEST_TPS = 9;
const SNAP_TPS = 0.25;
const DRAG_PX = 5;

const PlayIcon = ({ running }: { running: boolean }) => (
  <svg viewBox="0 0 12 12" aria-hidden="true">
    <path d={running ? "M2 1h3v10H2zM7 1h3v10H7z" : "M2 1l9 5-9 5z"} />
  </svg>
);

interface Speed {
  label: string;
  tps: number;
  step: number;
  real?: number;
  onTps: (tps: number) => void;
}

function SpeedSlider({ label, tps, step, real, onTps }: Speed) {
  const byPointer = useRef(false);
  const slowest = Math.min(SLOWEST_TPS, real ?? SLOWEST_TPS);
  const fastest = Math.max(FASTEST_TPS, Math.ceil(real ?? 0));
  const text = `${Number.isInteger(step) ? tps : tps.toFixed(1)} TPS`;
  return (
    <div className="cm-tps">
      <div>
        {real !== undefined && (
          <span
            className="cm-tps-real"
            data-testid="real-speed"
            style={{ "--at": (real - slowest) / (fastest - slowest) } as CSSProperties}
          />
        )}
        <input
          type="range"
          aria-label={label}
          aria-valuetext={tps === real ? `${text}, as solved` : text}
          title={real === undefined ? undefined : "The mark is the speed it was solved at"}
          min={slowest}
          max={fastest}
          step={step}
          value={tps}
          onPointerDown={() => (byPointer.current = true)}
          onPointerUp={() => (byPointer.current = false)}
          onPointerCancel={() => (byPointer.current = false)}
          onChange={(e) => {
            const wanted = Number(e.target.value);
            const snaps = byPointer.current && real !== undefined && Math.abs(wanted - real) <= SNAP_TPS;
            onTps(snaps ? real : wanted);
          }}
        />
      </div>
      <span>{text}</span>
    </div>
  );
}

function CubePlayer(props: {
  showReplay: ShowReplay;
  setup: string;
  turns: readonly string[];
  shades: Shades;
  at: number;
  whose: Whose;
  hasBetter: boolean;
  running: boolean;
  speed: Speed;
  onWhose: (whose: Whose) => void;
  onToggle: () => void;
}) {
  const { whose, running } = props;
  const [turnedBack, setTurnedBack] = useState(0);
  const pressed = useRef<{ x: number; y: number; dragged: boolean } | null>(null);
  const turnBack = () => setTurnedBack((times) => times + 1);
  return (
    <div className="cm-player">
      <div
        className="cm-player-cube"
        role="button"
        tabIndex={0}
        aria-label="Turn the cube back"
        title="Drag to turn the cube, click to turn it back"
        onPointerDownCapture={(e) => (pressed.current = { x: e.clientX, y: e.clientY, dragged: false })}
        onPointerMoveCapture={(e) => {
          const from = pressed.current;
          if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) >= DRAG_PX) from.dragged = true;
        }}
        onPointerUpCapture={() => {
          if (pressed.current?.dragged === false) turnBack();
          pressed.current = null;
        }}
        onPointerCancelCapture={() => (pressed.current = null)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          turnBack();
        }}
      >
        <ReplayCube
          show={props.showReplay}
          setup={props.setup}
          turns={props.turns}
          shades={props.shades}
          at={props.at}
          turnedBack={turnedBack}
        />
      </div>
      <div className="cm-plays">
        <button type="button" aria-pressed={whose === "yours"} onClick={() => props.onWhose("yours")}>
          Yours
        </button>
        <button type="button" className="cm-play" aria-label={running ? "Pause" : "Play"} onClick={props.onToggle}>
          <PlayIcon running={running} />
        </button>
        <button
          type="button"
          aria-pressed={whose === "better"}
          disabled={!props.hasBetter}
          onClick={() => props.onWhose("better")}
        >
          Better
        </button>
      </div>
      <SpeedSlider key={whose} {...props.speed} />
    </div>
  );
}

const GRAPH = { smallest: 84, tallest: 170, share: 0.35, otherRem: 22.4 };

function graphHeightNow() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const free = window.innerHeight - GRAPH.otherRem * rem;
  return Math.round(Math.min(GRAPH.tallest, Math.max(GRAPH.smallest, free * GRAPH.share)));
}

function useGraphHeight() {
  const [height, setHeight] = useState(graphHeightNow);
  useEffect(() => {
    const measure = () => setHeight(graphHeightNow());
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  return height;
}

function Replay(props: AnalysisProps & { record: AnalysisRecord }) {
  const { record, history, algorithms, movesFor, tps, video } = props;
  const videoShown = video !== null && props.videoShown === true;
  const { steps, colour } = record;
  const costs = useMemo(() => stepCosts(record, algorithms, movesFor), [record, algorithms, movesFor]);
  const held = useMemo(() => pauses(record), [record]);
  const sums = useMemo(() => averages(history, record.solveStart), [history, record]);
  const start = props.edited && !startUnseen(record) ? undefined : record.start;
  const setup = [start ?? props.scramble, ...record.hold].filter(Boolean).join(" ");
  const better = useMemo(
    () =>
      costs.map(({ alg }, index) => {
        const { name } = steps[index]!;
        const before = costs.slice(0, index).flatMap((cost) => cost.moves);
        const start = [setup, ...before].filter(Boolean).join(" ");
        if (name === "cross" && colour !== null) return crossRun(colour, start);
        return alg === null ? null : betterRun({ colour, name, alg, start });
      }),
    [costs, setup, colour, steps],
  );
  const shades = useMemo(
    () =>
      lookAhead({
        colour,
        start: setup,
        steps: costs.map(({ index, moves }) => ({ name: steps[index]!.name, moves })),
      }),
    [costs, setup, colour, steps],
  );
  const line = useMemo(() => yoursTimeline(record), [record]);
  const { perSecond, rotations } = useMemo(() => pace(record), [record]);
  const real = Math.max(0.1, Math.round(perSecond * 10) / 10);
  const [yoursTps, setYoursTps] = useState(real);
  const playback = usePlayback({
    record,
    line,
    better,
    tps,
    rate: yoursTps / real,
    opensOn:
      props.opensOn === undefined || props.opensOn === null
        ? { step: costliest(costs) ?? 0, whose: "yours" }
        : { step: props.opensOn, whose: "better" },
  });
  const graphHeight = useGraphHeight();
  const { whose, at, run } = playback;
  const isBetter = whose === "better" && run !== null;
  const betterLine = useMemo(() => betterTimeline(run?.moves ?? [], tps), [run, tps]);
  const cubeLine = isBetter ? betterLine : line;
  const speed: Speed = isBetter
    ? { label: "Speed of Better", tps, step: 1, onTps: props.onTps }
    : { label: "Speed of Yours", tps: yoursTps, step: 0.1, real, onTps: setYoursTps };
  const pick = (index: number) => playback.go(index, whose);
  const worst = costs
    .filter((cost) => tenths(cost.cost) !== "0.0")
    .sort((a, b) => b.cost - a.cost)
    .slice(0, 3);
  const lost = record.outcome === "partial";
  const left = lost || props.penalty === "DNF" ? stepsLeft(record).map((name) => STEPS[name].title) : [];
  const notes = [
    left.length > 0 && (lost ? `${left.join(", ")} not worked out` : `DNF: ${left.join(", ")} not done`),
    record.gaps && record.gaps.length > 0 && `Not seen: ${record.gaps.map(stretch).join(", ")}`,
  ].filter((note) => typeof note === "string");
  const cube = (
    <div className="cm-pair">
      <CubePlayer
        showReplay={props.showReplay}
        setup={isBetter ? run.start : setup}
        turns={cubeLine.turns}
        shades={shades[playback.step]!}
        at={isBetter ? turnsMade(betterLine, playback.slots) : turnsMade(line, at, playback.movedTo)}
        whose={whose}
        hasBetter={run !== null}
        running={playback.running}
        speed={speed}
        onWhose={(wanted) => playback.go(playback.step, wanted)}
        onToggle={playback.toggle}
      />
      <StepFacts
        record={record}
        step={steps[playback.step]!}
        cost={costs[playback.step]!}
        better={run?.moves ?? null}
        pauses={held.filter((pause) => pause.step === playback.step)}
        sums={sums}
      />
    </div>
  );
  return (
    <>
      {start !== undefined && (
        <p role="note" className="cm-start-note">
          {startUnseen(record)
            ? "The start of this solve was not seen, so it is analysed from the first step the camera saw in full."
            : "The cube did not match this scramble when the solve started, so the solve is analysed from the state the camera saw."}
        </p>
      )}
      {videoShown && <Video url={video} onElement={playback.setVideo} />}
      {!videoShown && cube}
      <div className="cm-speed-group">
        <div className="cm-fix">
          {worst.length > 0 && (
            <div role="group" aria-label="Fix first">
              <span>Fix first</span>
              {worst.map((cost) => (
                <button
                  key={cost.index}
                  type="button"
                  aria-pressed={cost.index === playback.step}
                  onClick={() => pick(cost.index)}
                >
                  {`${STEPS[steps[cost.index]!.name].title} \u2212${tenths(cost.cost)} s`}
                </button>
              ))}
            </div>
          )}
          <div className="cm-pace">
            {notes.map((note) => (
              <span key={note} role="note">
                {note}
              </span>
            ))}
            <span>{`${perSecond.toFixed(1)} TPS, ${plural(rotations, "rotation")}`}</span>
            {video !== null && (
              <button type="button" className="cm-linkbtn cm-link" onClick={() => props.onVideoShown?.(!videoShown)}>
                {videoShown ? "Hide video" : "Show video"}
              </button>
            )}
          </div>
        </div>
        <SpeedGraph
          record={record}
          picked={playback.step}
          now={at}
          height={graphHeight}
          onPick={pick}
          onSeek={playback.seek}
        />
      </div>
      {videoShown && cube}
      <Lists steps={steps} costs={costs} pauses={held} />
    </>
  );
}

function Video(props: { url: string; onElement?: (element: HTMLVideoElement | null) => void }) {
  return (
    <video
      ref={props.onElement}
      className="cm-solve-player"
      src={props.url}
      controls
      muted
      playsInline
      preload="auto"
    />
  );
}

export function Analysis(props: AnalysisProps) {
  const { record, video } = props;
  const hasSteps = record !== null && record.steps.length > 0;
  return (
    <div className="cm-analysis" data-bare={!hasSteps || undefined}>
      {hasSteps ? (
        <Replay key={record.id} {...props} record={record} />
      ) : (
        <>
          {record?.outcome === "failed" && <Failure record={record} onReadings={props.onReadings ?? null} />}
          {video !== null && <Video url={video} />}
        </>
      )}
    </div>
  );
}
