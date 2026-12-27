import { useMemo, useState, type CSSProperties } from "react";
import type { AnalysisRecord, CaseKey, StepRecord } from "../storage/solveStore";
import { averageTps } from "../analysis/speed";
import { costliest, stepCosts, type MovesFor } from "../analysis/stepCost";
import { STEPS, seconds } from "./Analysis";
import { SpeedGraph } from "./SpeedGraph";

const HEIGHT = 64;

const CASE_FAMILIES: Record<string, { title: string; perm?: boolean }> = {
  EO: { title: "OLL edges" },
  OCLL: { title: "OLL corners" },
  OLL: { title: "OLL" },
  CPLL: { title: "PLL corners" },
  EPLL: { title: "PLL edges", perm: true },
  PLL: { title: "PLL", perm: true },
};

function stepLabel({ name, case: found }: StepRecord): string {
  if (found === null) return STEPS[name].title;
  if (found.endsWith(" skip")) return found;
  const [family, ...rest] = found.split(" ");
  const known = CASE_FAMILIES[family!];
  if (!known) return `${STEPS[name].title} (${found})`;
  return `${known.title} (${rest.join(" ")}${known.perm ? " perm" : ""})`;
}

const time = (ms: number) => `${seconds(ms)}\u00a0s`;

interface SplitsProps {
  record: AnalysisRecord;
  algorithms: ReadonlyMap<CaseKey, string> | null;
  movesFor: MovesFor;
  onOpen: (step: number) => void;
}

function Strip({ record, algorithms, movesFor, onOpen }: SplitsProps) {
  const costs = useMemo(() => stepCosts(record, algorithms, movesFor), [record, algorithms, movesFor]);
  const [chosen, setChosen] = useState<number | null>(null);
  const picked = chosen ?? costliest(costs) ?? 0;
  const step = record.steps[picked]!;
  const cost = costs[picked]!;
  const says = [`${stepLabel(step)}: ${time(step.end - step.start)}`];
  if (step.name !== "cross" && cost.turns > 0) says.push(`${time(cost.look)} recognition`);
  const gains = seconds(cost.cost) !== "0.00";
  return (
    <>
      <SpeedGraph strip record={record} picked={picked} onPick={setChosen} height={HEIGHT} />
      <div className="cm-splits-note">
        <p role="status" aria-label="Picked step">
          {says.join(" \u00b7 ")} {"\u00b7 "}
          <button type="button" className="cm-linkbtn" onClick={() => onOpen(picked)}>
            {gains ? `gain ${time(cost.cost)}` : "open analysis"}
          </button>
        </p>
        <span>{averageTps(record).toFixed(1)} TPS</span>
      </div>
    </>
  );
}

export function Splits({ style, ...props }: SplitsProps & { style?: CSSProperties | undefined }) {
  if (props.record.steps.length === 0) return null;
  return (
    <section className="cm-splits" style={style} aria-label="Last solve">
      <Strip key={props.record.id} {...props} />
    </section>
  );
}
