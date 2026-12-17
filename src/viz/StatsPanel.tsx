import type { Measures, Stats } from "../stats/stats";
import { formatAverage, formatSingle, type TimeFormat } from "../stats/format";

const MEASURES: [keyof Measures, string][] = [
  ["single", "time"],
  ["mo3", "mo3"],
  ["ao5", "ao5"],
  ["ao12", "ao12"],
  ["ao100", "ao100"],
];

/** cstimer's current / best table. A value opens the solves behind it; "–" does nothing. */
export function StatsPanel(props: {
  stats: Stats;
  format: TimeFormat;
  onOpen: (kind: keyof Measures, which: "current" | "best") => void;
}) {
  const { stats, format } = props;
  const cell = (kind: keyof Measures, which: "current" | "best") => {
    const v = stats[which][kind];
    const testId = `${which}-${kind}`;
    if (v === null) return <td data-testid={testId}>–</td>;
    return (
      <td data-testid={testId} className="cm-click" onClick={() => props.onOpen(kind, which)}>
        {kind === "single" ? formatSingle(v, format) : formatAverage(v, format)}
      </td>
    );
  };
  return (
    <table className="cm-vs" data-testid="vs-best">
      <thead>
        <tr>
          <th />
          <th scope="col">current</th>
          <th scope="col">best</th>
        </tr>
      </thead>
      <tbody>
        {MEASURES.map(([kind, label]) => (
          <tr key={kind}>
            <th scope="row">{label}</th>
            {cell(kind, "current")}
            {cell(kind, "best")}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
