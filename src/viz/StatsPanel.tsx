import type { Measures, Stats } from "../stats/stats";
import { formatAverage, formatSingle } from "../app/format";

const MEASURES: [keyof Measures, string][] = [
  ["single", "time"],
  ["mo3", "mo3"],
  ["ao5", "ao5"],
  ["ao12", "ao12"],
  ["ao100", "ao100"],
];

const formatSingleOrDash = (ms: number | null) => (ms === null ? "–" : formatSingle(ms));

/** Current and best values, and the solve count and mean. */
export function StatsPanel({ stats }: { stats: Stats }) {
  return (
    <>
      <table className="vs-best" data-testid="vs-best">
        <thead>
          <tr>
            <th />
            <th scope="col">current</th>
            <th scope="col">best</th>
          </tr>
        </thead>
        <tbody>
          {MEASURES.map(([key, label]) => (
            <tr key={key}>
              <th scope="row">{label}</th>
              <td>{key === "single" ? formatSingleOrDash(stats.current.single) : formatAverage(stats.current[key])}</td>
              <td>{key === "single" ? formatSingleOrDash(stats.best.single) : formatAverage(stats.best[key])}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="summary">
        <div>
          solves: <span data-testid="count">{stats.count}</span>
        </div>
        <div>
          mean: <span data-testid="mean">{formatAverage(stats.mean)}</span>
        </div>
      </div>
    </>
  );
}
