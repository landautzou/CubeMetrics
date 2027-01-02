import { useState, type KeyboardEvent, type PointerEvent } from "react";
import { formatAverage, type TimeFormat } from "../stats/format";
import {
  POINT_LEAST,
  nextUnit,
  type Change,
  type Phase,
  type Point,
  type Progress as Found,
  type Range,
  type Unit,
} from "../training/overTime";

const RANGE_NAMES: [Range, string][] = [
  ["month", "Last 30 days"],
  ["year", "Last year"],
  ["all", "All"],
];
const PHASE_NAMES: Record<Phase, string> = { cross: "Cross", F2L: "F2L", OLL: "OLL", PLL: "PLL" };
const TICK_STEPS = [100, 200, 500, 1000, 2000, 5000, 10_000, 20_000, 30_000, 60_000];
const SAME = 50;

const dayName = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
const monthName = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", year: "numeric" });
const axisName = (at: number, unit: Unit) => (unit === "month" ? monthName(at) : dayName(at));
const pointName = (at: number, unit: Unit) => (unit === "week" ? `Week of ${dayName(at)}` : axisName(at, unit));
const solvesOf = (count: number) => `${count.toLocaleString("en-US")} solve${count === 1 ? "" : "s"}`;

function labelsFor(from: number, to: number, unit: Unit, most: number): number[] {
  const starts: number[] = [];
  for (let at = from; at <= to; at = nextUnit(at, unit)) starts.push(at);
  const every = Math.ceil(starts.length / most);
  return starts.filter((_, i) => i % every === 0);
}

interface Scale {
  step: number;
  low: number;
  high: number;
  ticks: number[];
}

function scaleFor(points: readonly Point[], span: number, wanted: number): Scale {
  const means = points.map((point) => point.mean);
  const middle = (Math.min(...means) + Math.max(...means)) / 2;
  const step = TICK_STEPS.find((one) => span / one <= wanted) ?? TICK_STEPS.at(-1)!;
  const low = Math.max(0, middle - span / 2);
  const high = low + span;
  const ticks: number[] = [];
  for (let tick = Math.ceil(low / step) * step; tick <= high; tick += step) ticks.push(tick);
  return { step, low, high, ticks };
}

function tickName(tick: number, { step, high }: Scale, format: TimeFormat): string {
  if (high >= 60_000) return formatAverage(tick, format).replace(/\.0+$/, "");
  return (tick / 1000).toFixed(step < 1000 ? 1 : 0);
}

const spanOf = (points: readonly Point[]) => {
  const means = points.map((point) => point.mean);
  return means.length === 0 ? 0 : Math.max(...means) - Math.min(...means);
};
const roomy = (span: number) => Math.max(1000, span * 1.3);

function Chart(props: {
  name: string;
  points: readonly Point[];
  unit: Unit;
  span: number;
  ticks: number;
  dates: number;
  from: number;
  to: number;
  format: TimeFormat;
}) {
  const { name, points, unit, format, from, to } = props;
  const [asked, setPicked] = useState<number | null>(null);
  const picked = asked !== null && asked < points.length ? asked : null;
  const scale = scaleFor(points, props.span, props.ticks);
  const across = (at: number) => (to === from ? 50 : ((at - from) / (to - from)) * 100);
  const up = (time: number) => ((scale.high - time) / (scale.high - scale.low)) * 100;
  const nearest = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = ((e.clientX - box.left) / box.width) * 100;
    const away = points.map(({ at }) => Math.abs(across(at) - share));
    setPicked(away.indexOf(Math.min(...away)));
  };
  const byKey = (e: KeyboardEvent) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (by === undefined) return;
    e.preventDefault();
    setPicked(Math.min(points.length - 1, Math.max(0, (picked ?? points.length - 1) + by)));
  };
  const tell = (point: Point) =>
    `${pointName(point.at, unit)}: ${formatAverage(point.mean, format)}, ${solvesOf(point.count)}`;
  const shown = picked === null ? null : points[picked]!;
  return (
    <div className="cm-progress-chart">
      <div className="cm-progress-ticks" aria-hidden="true">
        {scale.ticks.map((tick) => (
          <span key={tick} style={{ top: `${up(tick)}%` }}>
            {tickName(tick, scale, format)}
          </span>
        ))}
      </div>
      <div
        className="cm-progress-plot"
        role="slider"
        tabIndex={0}
        aria-label={`${name} over time`}
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={(picked ?? points.length - 1) + 1}
        aria-valuetext={tell(shown ?? points.at(-1)!)}
        onPointerMove={nearest}
        onPointerDown={nearest}
        onPointerLeave={() => setPicked(null)}
        onBlur={() => setPicked(null)}
        onKeyDown={byKey}
      >
        {scale.ticks.map((tick) => (
          <hr key={tick} style={{ top: `${up(tick)}%` }} />
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={points.map((point) => `${across(point.at)},${up(point.mean)}`).join(" ")} />
        </svg>
        {shown && <em style={{ left: `${across(shown.at)}%` }} />}
        {points.map((point, i) => (
          <i
            key={point.at}
            data-picked={i === picked || undefined}
            style={{ left: `${across(point.at)}%`, top: `${up(point.mean)}%` }}
          />
        ))}
        {shown && (
          <output
            data-side={across(shown.at) > 50 ? "left" : "right"}
            style={{ left: `${across(shown.at)}%`, top: `${up(shown.mean)}%` }}
          >
            <b>{formatAverage(shown.mean, format)}</b>
            <span>{pointName(shown.at, unit)}</span>
            <span>{solvesOf(shown.count)}</span>
          </output>
        )}
      </div>
      <div className="cm-progress-dates" aria-hidden="true">
        {labelsFor(from, to, unit, props.dates).map((at) => (
          <span key={at} style={{ left: `${across(at)}%` }}>
            {axisName(at, unit)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Changed({ change, format }: { change: Change; format: TimeFormat }) {
  const by = change.was - change.now;
  if (Math.abs(by) < SAME) return <b>about the same</b>;
  return (
    <b data-faster={by > 0 || undefined} data-slower={by < 0 || undefined}>
      {formatAverage(Math.abs(by), format)} s {by > 0 ? "faster" : "slower"}
    </b>
  );
}

function Headline({ found, format }: { found: Found; format: TimeFormat }) {
  const { change, count } = found;
  if (!change)
    return (
      <p className="cm-recap-headline">
        {count === 0 ? "No solves in this time." : `Only ${solvesOf(count)} in this time. Comparing needs 24.`}
      </p>
    );
  return (
    <p className="cm-recap-headline">
      Your last {change.solves} solves average {formatAverage(change.now, format)}. Your first {change.solves} in this
      time averaged {formatAverage(change.was, format)}: <Changed change={change} format={format} />.
    </p>
  );
}

function Table({ found, format }: { found: Found; format: TimeFormat }) {
  const { unit } = found;
  const rows = [...new Set([found, ...found.phases].flatMap(({ points }) => points.map(({ at }) => at)))].sort(
    (a, b) => b - a,
  );
  const phases = found.phases.filter(({ points }) => points.length > 0);
  const cell = (points: readonly Point[], at: number) => {
    const point = points.find((one) => one.at === at);
    return point ? formatAverage(point.mean, format) : "–";
  };
  return (
    <details className="cm-progress-table">
      <summary>Show the numbers</summary>
      <table>
        <thead>
          <tr>
            <th scope="col">{unit === "day" ? "Day" : unit === "week" ? "Week of" : "Month"}</th>
            <th scope="col">Solves</th>
            <th scope="col">Average</th>
            {phases.map(({ phase }) => (
              <th key={phase} scope="col">
                {PHASE_NAMES[phase]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((at) => (
            <tr key={at}>
              <th scope="row">{axisName(at, unit)}</th>
              <td>{found.points.find((one) => one.at === at)?.count ?? "–"}</td>
              <td>{cell(found.points, at)}</td>
              {phases.map(({ phase, points }) => (
                <td key={phase}>{cell(points, at)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

export function Progress(props: {
  progress: Found | null;
  session: string;
  range: Range;
  format: TimeFormat;
  onRange: (range: Range) => void;
  onClose: () => void;
}) {
  const { progress: found, range, format } = props;
  const drawn = found && found.points.length > 1 ? found : null;
  const [from, to] = drawn ? [drawn.points[0]!.at, drawn.points.at(-1)!.at] : [0, 0];
  const phases = drawn?.phases.filter(({ points }) => points.length > 1) ?? [];
  const phaseSpan = roomy(Math.max(0, ...phases.map(({ points }) => spanOf(points))));
  const unit = found?.unit ?? "day";
  return (
    <section className="cm-recap cm-board cm-progress" aria-label="Progress">
      <header>
        <h2>Progress{props.session && `: ${props.session}`}</h2>
        <div role="group" aria-label="Which time">
          {RANGE_NAMES.map(([one, name]) => (
            <button key={one} type="button" aria-pressed={one === range} onClick={() => props.onRange(one)}>
              {name}
            </button>
          ))}
        </div>
        <button type="button" className="cm-recap-close" aria-label="Close progress" onClick={props.onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 4l16 16M20 4L4 20" />
          </svg>
        </button>
      </header>
      {found && <Headline found={found} format={format} />}
      {found && !drawn && found.count > 0 && (
        <p>
          The graph starts when two different {unit}s have {POINT_LEAST} solves or more.
        </p>
      )}
      {drawn && (
        <>
          <section aria-label="Average">
            <h3>Average of each {unit}</h3>
            <Chart
              name="Average"
              points={drawn.points}
              unit={unit}
              span={roomy(spanOf(drawn.points))}
              ticks={5}
              dates={6}
              from={from}
              to={to}
              format={format}
            />
          </section>
          {phases.length > 0 ? (
            <section aria-label="Steps">
              <h3>Each step</h3>
              <p>
                From the solves the camera read. These graphs use the same scale, so a steeper line is a bigger change.
              </p>
              <div className="cm-progress-steps">
                {phases.map(({ phase, points, change }) => (
                  <div key={phase}>
                    <h4>
                      {PHASE_NAMES[phase]} {change && <Changed change={change} format={format} />}
                    </h4>
                    <Chart
                      name={PHASE_NAMES[phase]}
                      points={points}
                      unit={unit}
                      span={phaseSpan}
                      ticks={3}
                      dates={3}
                      from={from}
                      to={to}
                      format={format}
                    />
                  </div>
                ))}
              </div>
            </section>
          ) : (
            <p>With the camera on, this page also shows cross, F2L, OLL and PLL over time.</p>
          )}
          <Table found={drawn} format={format} />
          <p>
            A {unit} with fewer than {POINT_LEAST} solves is left out. DNFs don't count.
          </p>
        </>
      )}
    </section>
  );
}
