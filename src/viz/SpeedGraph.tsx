import { useLayoutEffect, useMemo, useRef, type CSSProperties } from "react";
import { averageTps, seenParts, speedAt, turnsSeen, type Timed } from "../analysis/speed";
import { STEPS, seconds } from "./Analysis";

export interface SpeedGraphProps {
  record: Timed;
  picked: number | null;
  onPick: (index: number) => void;
  onSeek?: (at: number) => void;
  now?: number | null;
  height?: number;
  strip?: boolean;
}

const WIDE = 1000;
const HEADROOM = 6;
const SAMPLES = 500;
const TICK = 5000;
const TICK_UNIT = 1000;
const TICK_CHARACTER = 6.5;
const INSET = 24;
const NEAR = 0.002;
const NUDGE = 500;
const NUDGES: Record<string, number> = { ArrowLeft: -NUDGE, ArrowDown: -NUDGE, ArrowRight: NUDGE, ArrowUp: NUDGE };

function fitNames(plot: HTMLElement) {
  for (const button of plot.querySelectorAll("button")) {
    const [long, short, time] = Array.from(button.querySelectorAll("span"), (text) => text.offsetWidth);
    const fits = (...texts: number[]) => Math.max(...texts) <= button.clientWidth;
    button.dataset.fit = fits(long!, time!) ? "long" : fits(short!, time!) ? "short" : fits(short!) ? "name" : "none";
  }
}

function roomForLastTick(tick: number, shareAfter: number): string {
  const half = (`${tick / TICK_UNIT}s`.length * TICK_CHARACTER) / 2;
  return `calc(${INSET}px + max(0px, ${half}px - ${shareAfter * 90}%))`;
}

export function SpeedGraph(props: SpeedGraphProps) {
  const { record, picked, onPick, onSeek, now = null, height = 170, strip = false } = props;
  const plot = useRef<HTMLDivElement>(null);
  const { steps, gaps = [] } = record;
  const start = steps[0]!.start;
  const end = Math.max(steps.at(-1)!.end, start + 1);
  const share = (at: number) => (at - start) / (end - start);
  const place = (from: number, to: number) => ({
    left: `${share(from) * 100}%`,
    width: `${(share(to) - share(from)) * 100}%`,
  });

  useLayoutEffect(() => {
    const element = plot.current!;
    const watch = new ResizeObserver(() => fitNames(element));
    watch.observe(element);
    return () => watch.disconnect();
  }, [steps]);

  const { max, average, curve } = useMemo(() => {
    const turns = turnsSeen(record);
    const span = end - start;
    const speeds = (from: number, to: number) => {
      const count = Math.max(2, Math.round(((to - from) / span) * SAMPLES));
      return Array.from({ length: count + 1 }, (_, i) => {
        const at = from + ((to - from) * i) / count;
        return [at, speedAt(record, at, turns)] as const;
      });
    };
    const peak = Math.max(0, ...seenParts(start, end, record.gaps).flatMap(([a, b]) => speeds(a, b).map(([, v]) => v)));
    const top = Math.max(8, Math.ceil(peak / 4) * 4);
    return {
      max: top,
      average: averageTps(record),
      curve: (from: number, to: number) =>
        `M${speeds(from, to)
          .map(
            ([at, v]) =>
              `${+(((at - start) / span) * WIDE).toFixed(1)} ${(height - (v / top) * (height - HEADROOM)).toFixed(1)}`,
          )
          .join("L")}`,
    };
  }, [record, start, end, height]);

  const seen = useMemo(() => seenParts(start, end, record.gaps), [start, end, record.gaps]);
  const step = picked === null ? null : (steps[picked] ?? null);
  const lines = useMemo(
    () => ({
      all: seen.map(([from, to]) => curve(from, to)),
      picked: step ? seenParts(step.start, step.end, record.gaps).map(([from, to]) => curve(from, to)) : [],
    }),
    [seen, curve, step, record.gaps],
  );

  const top = (v: number) => height - (v / max) * (height - HEADROOM);
  const ticks = Array.from({ length: Math.floor(end / TICK) + 1 }, (_, i) => i * TICK).filter((at) => at >= start);
  const isAt = (edge: number) => now !== null && Math.abs(share(now) - share(edge)) < NEAR;
  const showNow = now !== null && now >= start && now <= end && !(step && (isAt(step.start) || isAt(step.end)));

  const pickAt = (clientX: number, box: DOMRect) => {
    const at = start + ((clientX - box.left) / box.width) * (end - start);
    const index = steps.findIndex((s) => at < s.end);
    if (index >= 0) onPick(index);
  };

  return (
    <div
      className={`cm-speed${strip ? " cm-speed-strip" : ""}`}
      style={
        strip
          ? undefined
          : { paddingLeft: INSET, paddingRight: roomForLastTick(ticks.at(-1) ?? 0, 1 - share(ticks.at(-1) ?? 0)) }
      }
    >
      {!strip && (
        <div className="cm-speed-values" style={{ height }}>
          {Array.from({ length: max / 4 + 1 }, (_, i) => max - i * 4).map((v) => (
            <span key={v} style={{ top: top(v) }}>
              {v}
            </span>
          ))}
        </div>
      )}
      <div className="cm-speed-plot" ref={plot}>
        {step && <div data-part="picked" className="cm-speed-picked" style={place(step.start, step.end)} />}
        <div className="cm-speed-names">
          {steps.map((s, i) => {
            const time = seconds(s.end - s.start);
            const label = `${STEPS[s.name].title} ${time} s`;
            return (
              <button
                key={i}
                type="button"
                aria-pressed={i === picked}
                aria-label={label}
                title={label}
                style={place(s.start, s.end)}
                onClick={() => onPick(i)}
              >
                <span className="cm-speed-long">{STEPS[s.name].title}</span>
                <span className="cm-speed-short">{STEPS[s.name].short}</span>
                <span className="cm-speed-time">{time}</span>
              </button>
            );
          })}
        </div>
        <div className="cm-speed-lines" style={{ height }}>
          {seen.map(([from, to]) => (
            <div
              key={from}
              data-part="average"
              className="cm-speed-average"
              style={{ ...place(from, to), top: top(average) }}
            />
          ))}
          {!strip && gaps.map((gap) => <NotSeen key={gap.from} {...labelSpot(gap, step, share)} />)}
          <svg
            viewBox={`0 0 ${WIDE} ${height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            onClick={(e) => pickAt(e.clientX, e.currentTarget.getBoundingClientRect())}
          >
            {lines.all.map((d) => (
              <path key={d} data-part="line" d={d} />
            ))}
            {lines.picked.map((d) => (
              <path key={d} data-part="picked-line" className="cm-speed-picked-line" d={d} />
            ))}
          </svg>
          {showNow && <div data-part="now" className="cm-speed-now" style={{ left: `${share(now) * 100}%` }} />}
          {!strip &&
            ticks.map((at) => (
              <span key={at} className="cm-speed-tick" style={{ left: `${share(at) * 100}%` }}>
                {at / TICK_UNIT}s
              </span>
            ))}
        </div>
        {onSeek && <PlaceInSolve start={start} end={end} now={now ?? start} onSeek={onSeek} />}
      </div>
    </div>
  );
}

function PlaceInSolve(props: { start: number; end: number; now: number; onSeek: (at: number) => void }) {
  const { start, end, onSeek } = props;
  const now = Math.min(end, Math.max(start, props.now));
  return (
    <input
      type="range"
      className="cm-place"
      aria-label="Move through the solve"
      aria-valuetext={`${seconds(now)} s`}
      min={start}
      max={end}
      step={1}
      value={Math.round(now)}
      style={{ "--done": (now - start) / (end - start) } as CSSProperties}
      onChange={(e) => onSeek(Number(e.target.value))}
      onKeyDown={(e) => {
        const nudge = NUDGES[e.key];
        if (nudge === undefined) return;
        e.preventDefault();
        onSeek(Math.min(end, Math.max(start, now + nudge)));
      }}
    />
  );
}

function labelSpot(
  gap: { from: number; to: number },
  step: { start: number; end: number } | null,
  share: (at: number) => number,
) {
  const from = Math.max(0, share(gap.from));
  const to = Math.min(1, share(gap.to));
  const cuts = step ? [share(step.start), share(step.end)].filter((cut) => cut > from && cut < to) : [];
  const edges = [from, ...cuts, to];
  const parts = edges.slice(1).map((end, i) => [edges[i]!, end] as const);
  const [left, right] = parts.reduce((widest, part) => (part[1] - part[0] > widest[1] - widest[0] ? part : widest));
  return { left, right, besideLeft: left > from, besideRight: right < to };
}

function NotSeen(props: ReturnType<typeof labelSpot>) {
  const { left, right, besideLeft, besideRight } = props;
  const middle = `${((left + right) / 2) * 100}%`;
  const half = "2.3em";
  const spot = besideLeft
    ? `max(${middle}, calc(${left * 100}% + ${half}))`
    : besideRight
      ? `min(${middle}, calc(${right * 100}% - ${half}))`
      : middle;
  return (
    <span className="cm-speed-unseen" style={{ left: spot }}>
      not seen
    </span>
  );
}
