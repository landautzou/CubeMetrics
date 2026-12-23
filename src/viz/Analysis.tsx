import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { AnalysisRecord, CaseKey, ReadStats, StepRecord } from "../storage/solveStore";
import type { StepName } from "../tracking/steps";
import { invertMoves, parseMoves, type Face } from "../cube/moves";
import { Cube3D, type Demo, type ShowCube } from "./Cube3D";

export interface AnalysisProps {
  record: AnalysisRecord | null;
  history: readonly AnalysisRecord[];
  scramble: string;
  video: string | null;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  showCube: ShowCube;
  onReadings?: (() => void) | null;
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

type Stage = "cross" | "f2l" | "oll" | "pll";

const STEPS: Record<StepName, { title: string; short: string; stage: Stage }> = {
  cross: { title: "Cross", short: "Cross", stage: "cross" },
  "pair 1": { title: "Pair 1", short: "P1", stage: "f2l" },
  "pair 2": { title: "Pair 2", short: "P2", stage: "f2l" },
  "pair 3": { title: "Pair 3", short: "P3", stage: "f2l" },
  "pair 4": { title: "Pair 4", short: "P4", stage: "f2l" },
  edges: { title: "OLL edges", short: "EO", stage: "oll" },
  oll: { title: "OLL", short: "OLL", stage: "oll" },
  corners: { title: "PLL corners", short: "CP", stage: "pll" },
  pll: { title: "PLL", short: "PLL", stage: "pll" },
};

const STAGES: { stage: Stage; label: string }[] = [
  { stage: "cross", label: "Cross" },
  { stage: "f2l", label: "F2L" },
  { stage: "oll", label: "OLL" },
  { stage: "pll", label: "PLL" },
];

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

function stepTitle(step: StepRecord): string {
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

const seconds = (ms: number) => (ms / 1000).toFixed(2);
const averageText = ({ look, turn, count }: Sum) =>
  `average: look: ${seconds(look / count)}, turn ${seconds(turn / count)} (${count} solve${count === 1 ? "" : "s"})`;

const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const TO_TOP: Record<Face, string> = { U: "", D: "z2", F: "x", B: "x'", R: "z'", L: "z" };
function StepRow(props: {
  step: StepRecord;
  sums: Map<string, Sum>;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  onWatch: () => void;
  onAlgorithm: (alg: string) => void;
}) {
  const { step, sums } = props;
  const key = averageKey(step.name, step.case);
  const average = key === null ? undefined : sums.get(key);
  const wholeKind = WHOLE_KIND[step.name];
  const whole = wholeKind && step.whole !== null ? sums.get(`${wholeKind} ${step.whole}`) : undefined;
  const taught = (isPair(step.name) || step.name === "oll") && step.case !== null && step.case !== "OLL skip";
  const reference = taught ? props.algorithms?.get(step.case!) : undefined;
  return (
    <li className={`cm-step cm-stage-${STEPS[step.name].stage}`}>
      <button
        type="button"
        className="cm-step-line cm-step-watch"
        aria-label={`Watch ${STEPS[step.name].title}`}
        onClick={props.onWatch}
      >
        {stepTitle(step)} look: {seconds(step.first - step.start)} | turn: {seconds(step.end - step.first)}
      </button>
      {average && <div className="cm-step-line cm-step-average">{averageText(average)}</div>}
      {whole && (
        <div className="cm-step-line cm-step-average">
          one-look {caseTitle(step.whole!)} {averageText(whole)}
        </div>
      )}
      {reference && (
        <button
          type="button"
          className="cm-step-line cm-step-alg"
          aria-label="Play J Perm's algorithm"
          onClick={() => props.onAlgorithm(reference)}
        >
          J Perm: <span>{reference}</span>
        </button>
      )}
    </li>
  );
}

const W = 760;
const LEFT = 30;
const RIGHT = 8;
const TOP = 18;
const BOTTOM = 150;
const H = 172;
const SIGMA = 400;
const SAMPLE = 20;
const KICK = 500;

const isTurn = (move: string) => !/^[xyz]/.test(move);

function speed(turns: readonly number[], at: number): number {
  let sum = 0;
  for (const t of turns) {
    const d = (at - t) / SIGMA;
    if (d > -4 && d < 4) sum += Math.exp(-0.5 * d * d);
  }
  return (sum / (SIGMA * Math.sqrt(2 * Math.PI))) * 1000;
}

function Graph(props: { record: AnalysisRecord; now: number | null; onSeek: ((at: number) => void) | null }) {
  const { record, now, onSeek } = props;
  const [hover, setHover] = useState<number | null>(null);
  const shape = useMemo(() => {
    const { moves, steps } = record;
    const t0 = Math.min(0, moves[0]?.at ?? 0, steps[0]?.start ?? 0);
    const end = Math.max(record.ms, moves.at(-1)?.at ?? 0, steps.at(-1)?.end ?? 0);
    const t1 = end > t0 ? end : t0 + 1000;
    const turns = moves.filter((m) => isTurn(m.move)).map((m) => m.at);
    const samples: [number, number][] = [];
    for (let t = t0; t <= t1; t += SAMPLE) samples.push([t, speed(turns, t)]);
    const peak = Math.max(...samples.map(([, v]) => v));
    const gap = peak > 10 ? 5 : 2;
    const top = Math.max(4, Math.ceil(peak / gap) * gap);
    return { t0, t1, turns, samples, top, gap };
  }, [record]);
  const { t0, t1, samples, top, gap, turns } = shape;
  const x = (t: number) => LEFT + ((t - t0) / (t1 - t0)) * (W - LEFT - RIGHT);
  const y = (v: number) => BOTTOM - (v / top) * (BOTTOM - TOP);
  const clampX = (value: number) => Math.min(W - RIGHT, Math.max(LEFT, value));
  const timeAt = (clientX: number, svg: SVGSVGElement) => {
    const box = svg.getBoundingClientRect();
    const at = t0 + ((((clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT)) * (t1 - t0);
    return Math.round(Math.min(t1, Math.max(t0, at)));
  };
  const line = samples.map(([t, v], i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const yTicks = Array.from({ length: top / gap + 1 }, (_, i) => i * gap);
  const every = t1 - t0 > 12_000 ? 2000 : 1000;
  const xTicks = Array.from(
    { length: Math.floor(t1 / every) - Math.ceil(t0 / every) + 1 },
    (_, i) => (Math.ceil(t0 / every) + i) * every,
  );
  const stages = STAGES.filter((s) => record.steps.some((step) => STEPS[step.name].stage === s.stage));
  const hovered = hover === null ? null : record.steps.find((s) => hover >= s.start && hover <= s.end);
  const pointer = (e: ReactPointerEvent<SVGSVGElement>) => setHover(timeAt(e.clientX, e.currentTarget));
  return (
    <div className="cm-graph">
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
        onClick={(e) => onSeek?.(timeAt(e.clientX, e.currentTarget))}
        onKeyDown={(e) => {
          if (now === null || !onSeek || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          e.preventDefault();
          onSeek(Math.min(t1, Math.max(t0, now + (e.key === "ArrowLeft" ? -KICK : KICK))));
        }}
      >
        {record.steps.map((step, i) => {
          const left = x(step.start) + (i ? 1 : 0);
          const width = Math.max(0, x(step.end) - x(step.start) - (i ? 1 : 0) - (i < record.steps.length - 1 ? 1 : 0));
          const { short, stage } = STEPS[step.name];
          return (
            <g key={i} data-testid="band" className={`cm-band cm-stage-${stage}`}>
              <title>{`${stepTitle(step)} ${seconds(step.start)} to ${seconds(step.end)} s`}</title>
              <rect x={left} y={TOP} width={width} height={BOTTOM - TOP} />
              <rect className="cm-band-edge" x={left} y={TOP} width={width} height={3} />
              {width >= short.length * 6.5 + 4 && (
                <text x={left + width / 2} y={TOP - 5} textAnchor="middle">
                  {short}
                </text>
              )}
            </g>
          );
        })}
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
          <strong>{seconds(hover)} s</strong> {speed(turns, hover).toFixed(1)} turns/s
          {hovered && <> · {stepTitle(hovered)}</>}
        </div>
      )}
      <div className="cm-graph-legend">
        {stages.map(({ stage, label }) => (
          <span key={stage} className={`cm-stage-${stage}`}>
            <i className="cm-swatch" /> {label}
          </span>
        ))}
        <span className="cm-graph-note">turns per second, averaged over about a second</span>
      </div>
    </div>
  );
}

export function Analysis(props: AnalysisProps) {
  const { record, history, video } = props;
  const player = useRef<HTMLVideoElement>(null);
  const offset = record?.videoStart ?? 0;
  const [now, setNow] = useState<number | null>(null);
  const [attached, setAttached] = useState<string | null>(null);
  const [videoHidden, setVideoHidden] = useState(false);
  const [cubeHidden, setCubeHidden] = useState(false);
  const [demo, setDemo] = useState<Demo | null>(null);
  const [playing, setPlaying] = useState(false);
  const sums = useMemo(
    () => (record ? averages(history, record.solveStart) : new Map<string, Sum>()),
    [history, record],
  );
  const shown = now ?? 0;
  const shownRef = useRef(shown);
  const origin = useRef(0);
  useLayoutEffect(() => {
    shownRef.current = shown;
  });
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
      setPlaying(true);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(tick);
    };
    const pause = () => setPlaying(false);
    const seeked = () => {
      setDemo(null);
      sync();
    };
    sync();
    element.addEventListener("timeupdate", sync);
    element.addEventListener("seeked", seeked);
    element.addEventListener("play", play);
    element.addEventListener("pause", pause);
    element.addEventListener("ended", pause);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener("timeupdate", sync);
      element.removeEventListener("seeked", seeked);
      element.removeEventListener("play", play);
      element.removeEventListener("pause", pause);
      element.removeEventListener("ended", pause);
    };
  }, [video, offset]);

  const end = record?.ms ?? 0;
  useEffect(() => {
    if (video !== null || !playing) return;
    origin.current = performance.now() - shownRef.current;
    let frame = requestAnimationFrame(function tick() {
      const at = Math.min(end, Math.round(performance.now() - origin.current));
      setNow(at);
      if (at < end) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [video, playing, end]);

  useEffect(() => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => setAttached(video));
    });
    return () => cancelAnimationFrame(frame);
  }, [video]);

  const seek = (at: number) => {
    setDemo(null);
    const element = player.current;
    if (element) element.currentTime = Math.max(0, (at - offset) / 1000);
    origin.current = performance.now() - at;
    setNow(at);
  };
  const play = () => {
    setDemo(null);
    if (player.current) void player.current.play();
    else setPlaying(true);
  };
  const pause = () => {
    if (player.current) player.current.pause();
    else setPlaying(false);
  };
  const showAlgorithm = (alg: string) => {
    pause();
    const top = record?.colour ? TO_TOP[OPPOSITE[record.colour]] : "";
    setDemo({ setup: [top, ...invertMoves(parseMoves(alg))].filter(Boolean).join(" "), alg });
  };
  const drawn = record !== null && (record.moves.length > 0 || record.steps.length > 0);

  return (
    <div className="cm-analysis">
      {video !== null && (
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
      )}
      {drawn && (
        <div className="cm-solve-cube">
          {!cubeHidden && (
            <Cube3D
              show={props.showCube}
              setup={record.start ?? props.scramble}
              moves={moves}
              demo={demo}
              label="Solve cube"
            />
          )}
          <div className="cm-solve-cube-controls">
            <button type="button" onClick={playing ? pause : play}>
              {playing ? "Pause" : "Play"}
            </button>
            {video !== null && (
              <button type="button" onClick={() => setVideoHidden((was) => !was)}>
                {videoHidden ? "Show video" : "Hide video"}
              </button>
            )}
            <button type="button" onClick={() => setCubeHidden((was) => !was)}>
              {cubeHidden ? "Show cube" : "Hide cube"}
            </button>
          </div>
        </div>
      )}
      {record?.outcome === "failed" && <Failure record={record} onReadings={props.onReadings ?? null} />}
      {record?.start !== undefined && (
        <p role="note" className="cm-start-note">
          The cube did not match this scramble when the solve started, so the solve is analysed from the state the
          camera saw.
        </p>
      )}
      {drawn && <Graph record={record} now={now} onSeek={seek} />}
      {record !== null && record.steps.length > 0 && (
        <ol className="cm-steps" aria-label="Steps">
          {record.steps.map((step, i) => (
            <StepRow
              key={i}
              step={step}
              sums={sums}
              algorithms={props.algorithms}
              onWatch={() => {
                seek(step.start);
                play();
              }}
              onAlgorithm={showAlgorithm}
            />
          ))}
        </ol>
      )}
    </div>
  );
}
