import type { Solve, Stats } from "../stats/stats";
import { formatAverage, formatSolve } from "../app/format";

/** Newest solve first; clicking a row calls onSelect with that solve's index in the session. */
export function SolveList({
  solves,
  stats,
  selected,
  onSelect,
}: {
  solves: Solve[];
  stats: Stats;
  selected: number | null;
  onSelect: (index: number) => void;
}) {
  return (
    <div className="solve-list">
      <table className="solve-list-head">
        <thead>
          <tr>
            <th>#</th>
            <th>time</th>
            <th>ao5</th>
            <th>ao12</th>
          </tr>
        </thead>
      </table>
      <div className="solve-list-scroll">
        <table data-testid="solve-list">
          <tbody>
            {solves
              .map((solve, i) => (
                <tr key={i} onClick={() => onSelect(i)} className={selected === i ? "selected" : undefined}>
                  <td>{i + 1}</td>
                  <td>{formatSolve(solve)}</td>
                  <td>{formatAverage(stats.rows[i]!.ao5)}</td>
                  <td>{formatAverage(stats.rows[i]!.ao12)}</td>
                </tr>
              ))
              .reverse()}
          </tbody>
        </table>
      </div>
    </div>
  );
}
