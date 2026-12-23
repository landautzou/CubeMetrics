import { useMemo, useState, type CSSProperties } from "react";
import type { AnalysisRecord, CaseKey } from "../storage/solveStore";
import { costliest, stepCosts, type StepCost } from "../analysis/stepCost";
import { STEPS, seconds, speed, stepTitle } from "./Analysis";

const W = 1000;
const H = 100;
const PAD = 8;
const SAMPLE = 40;
const LABEL_AT = 3;
const TIME_AT = 5;

const isTurn = (move: string) => !/^[xyz]/.test(move);

function why(cost: StepCost): string[] {
  const parts = [cost.cost > 0 ? `${seconds(cost.cost)} s to gain` : "Nothing to gain here"];
  if (cost.lookCost > 0) parts.push(`Looked ${seconds(cost.look)} s before turning`);
  if (cost.alg !== null && cost.extraTurns > 0)
    parts.push(
      `${cost.turns} turns, J Perm's ${cost.alg.replaceAll(" ", "\u00a0")} takes ${cost.turns - cost.extraTurns}`,
    );
  if (cost.undone.length > 0)
    parts.push(`Undone: ${cost.undone.map((run) => run.replaceAll(" ", "\u00a0")).join(", ")}`);
  return parts;
}

function Picked(props: {
  record: AnalysisRecord;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  onOpen: () => void;
}) {
  const { record } = props;
  const costs = useMemo(() => stepCosts(record, props.algorithms), [record, props.algorithms]);
  const [picked, setPicked] = useState(() => costliest(costs) ?? 0);
  const t0 = record.steps[0]!.start;
  const t1 = Math.max(record.steps.at(-1)!.end, t0 + 1);
  const pct = (t: number) => ((t - t0) / (t1 - t0)) * 100;
  const turns = record.moves.filter((m) => isTurn(m.move)).map((m) => m.at);
  const average = (turns.length / (t1 - t0)) * 1000;
  const samples: [number, number][] = [];
  for (let t = t0; t <= t1; t += SAMPLE) samples.push([t, speed(turns, t)]);
  const top = Math.max(1, ...samples.map(([, v]) => v), average) * 1.1;
  const y = (v: number) => H - PAD - (v / top) * (H - 2 * PAD);
  const line = samples.map(([t, v], i) => `${i ? "L" : "M"}${(pct(t) * 10).toFixed(1)} ${y(v).toFixed(1)}`).join(" ");
  const step = record.steps[picked]!;
  const cost = costs[picked]!;
  return (
    <>
      <div className="cm-split-row">
        {record.steps.map((s, i) => {
          const left = pct(s.start);
          const width = pct(s.end) - left;
          return (
            <button
              key={i}
              type="button"
              className="cm-split"
              aria-pressed={i === picked}
              aria-label={`${STEPS[s.name].title} ${seconds(s.end - s.start)} s`}
              title={`${stepTitle(s)} ${seconds(s.end - s.start)} s`}
              style={{ left: `${left}%`, width: `${width}%` }}
              onClick={() => setPicked(i)}
            >
              {width >= LABEL_AT && <span className="cm-split-name">{STEPS[s.name].short}</span>}
              {width >= TIME_AT && <span className="cm-split-time">{seconds(s.end - s.start)}</span>}
            </button>
          );
        })}
      </div>
      <svg
        className="cm-split-graph"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Turns a second through the solve, ${average.toFixed(1)} on average`}
      >
        <rect
          className="cm-split-band"
          x={pct(step.start) * 10}
          y={0}
          width={(pct(step.end) - pct(step.start)) * 10}
          height={H}
        />
        {record.steps.slice(1).map((s, i) => (
          <line
            key={i}
            data-edge=""
            className="cm-split-edge"
            x1={pct(s.start) * 10}
            x2={pct(s.start) * 10}
            y1={0}
            y2={H}
          />
        ))}
        <line className="cm-split-average" x1={0} x2={W} y1={y(average)} y2={y(average)} />
        <path className="cm-split-speed" d={line} />
      </svg>
      <div className="cm-split-note">
        <p role="status" aria-label="Picked step">
          <b>
            {stepTitle(step)} {seconds(step.end - step.start)} s
          </b>{" "}
          {why(cost).join(" · ")}
        </p>
        <span className="cm-split-average-text">{average.toFixed(1)} turns a second</span>
        <button type="button" onClick={props.onOpen}>
          Open analysis
        </button>
      </div>
    </>
  );
}

export function Splits(props: {
  record: AnalysisRecord;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  style?: CSSProperties | undefined;
  onOpen: () => void;
}) {
  if (props.record.steps.length === 0) return null;
  return (
    <section className="cm-splits" style={props.style} aria-label="Last solve">
      <Picked key={props.record.id} {...props} />
    </section>
  );
}
