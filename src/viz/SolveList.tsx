import { memo } from "react";
import type { Row, Solve } from "../stats/stats";
import type { SortKey } from "../stats/query";
import { formatAverage, formatSolve, type TimeFormat } from "../stats/format";

export const SolveList = memo(function SolveList(props: {
  solves: Solve[];
  rows: Row[];
  order: number[];
  pbs: Set<number>;
  format: TimeFormat;
  search: string | null;
  sort: SortKey;
  onSearch: (query: string | null) => void;
  onSort: (col: SortKey) => void;
  onOpen: (index: number) => void;
}) {
  const { solves, rows, format, search, sort } = props;
  return (
    <div className="cm-list">
      <table className="cm-times">
        <thead>
          <tr>
            <th className="cm-search-cell">
              <button
                type="button"
                className="cm-linkbtn"
                aria-label="Search solves"
                title="Search solves"
                onClick={() => props.onSearch(search === null ? "" : null)}
              >
                ⌕
              </button>
            </th>
            {(["time", "ao5", "ao12"] as const).map((col) => (
              <th
                key={col}
                scope="col"
                className={`cm-click${sort === col ? " cm-sorted" : ""}`}
                onClick={() => props.onSort(col)}
              >
                {col}
                {sort === col && <span className="cm-sort-mark">▴</span>}
              </th>
            ))}
          </tr>
          {search !== null && (
            <tr className="cm-search-row">
              <th colSpan={4}>
                <input
                  type="search"
                  autoFocus
                  value={search}
                  placeholder="#, time, DNF, scramble, date…"
                  onChange={(e) => props.onSearch(e.target.value)}
                />
                <span className="cm-search-count">{props.order.length}</span>
              </th>
            </tr>
          )}
        </thead>
        <tbody data-testid="solve-list">
          {props.order.map((i) => (
            <tr key={i} onClick={() => props.onOpen(i)}>
              <td>
                {i + 1}
                {solves[i]!.wrongScramble && (
                  <span className="cm-wrong-mark" title="The cube was not scrambled to this solve's scramble">
                    !
                  </span>
                )}
              </td>
              <td className={props.pbs.has(i) ? "cm-pb" : undefined}>{formatSolve(solves[i]!, format)}</td>
              <td>{formatAverage(rows[i]!.ao5, format)}</td>
              <td>{formatAverage(rows[i]!.ao12, format)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});
