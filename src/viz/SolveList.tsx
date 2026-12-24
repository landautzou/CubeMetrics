import { memo, useState, type UIEvent } from "react";
import type { Row, Solve } from "../stats/stats";
import type { SortKey } from "../stats/query";
import { formatAverage, formatSolve, type TimeFormat } from "../stats/format";

const ROWS_AT_ONCE = 200;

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
  const [drawn, setDrawn] = useState(ROWS_AT_ONCE);
  const onScroll = ({ currentTarget: box }: UIEvent) => {
    const below = box.scrollHeight - box.scrollTop - box.clientHeight;
    if (drawn < props.order.length && below < 2 * box.clientHeight) setDrawn(drawn + ROWS_AT_ONCE);
  };
  return (
    <div className="cm-list" onScroll={onScroll}>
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
          {props.order.slice(0, drawn).map((i) => (
            <tr key={i} onClick={() => props.onOpen(i)}>
              <td>
                {i + 1}
                {solves[i]!.wrongScramble && (
                  <span className="cm-wrong-mark" title="Wrong scramble">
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
