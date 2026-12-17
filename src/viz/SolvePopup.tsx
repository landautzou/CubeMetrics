import type { Penalty, Solve } from "../stats/stats";
import { formatDate, formatSolve, type TimeFormat } from "../stats/format";

export function SolvePopup(props: {
  number: number;
  solve: Solve;
  format: TimeFormat;
  onPenalty: (p: Penalty) => void;
  onComment: (comment: string) => void;
  onDelete: () => void;
  onCopy: (text: string) => void;
  onOpenUrl: (url: string) => void;
  onOneSolve: () => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { solve, format } = props;
  const time = formatSolve(solve, format);
  const date = formatDate(solve.date);
  const algUrl = `https://alg.cubing.net/?setup=${encodeURIComponent(solve.scramble)}`;
  return (
    <div
      className="cm-dialog cm-dialog-solve"
      role="dialog"
      aria-modal="true"
      aria-label={`Solves No. ${props.number}`}
    >
      <div className="cm-title">Solves No. {props.number}</div>
      <div className="cm-solve-body">
        <div className="cm-solve-time" data-testid="popup-time">
          {time}
        </div>
        <div className="cm-solve-penalties">
          <button
            type="button"
            className="cm-linkbtn cm-copy"
            aria-label="Copy"
            title="Copy"
            onClick={() => props.onCopy(`${time}   ${solve.scramble}   @${date}`)}
          >
            📋
          </button>
          <span role="group" aria-label="Penalty">
            {(["OK", "+2", "DNF"] as const).map((p) => (
              <span key={p}>
                {" | "}
                <button
                  type="button"
                  className={`cm-linkbtn cm-link${solve.penalty === p ? " cm-active" : ""}`}
                  aria-pressed={solve.penalty === p}
                  onClick={() => props.onPenalty(p)}
                >
                  {p}
                </button>
              </span>
            ))}
          </span>
          {" | "}
          <input type="button" value="X" aria-label="Delete" title="Delete this solve" onClick={props.onDelete} />
        </div>
        <table className="cm-solve-fields">
          <tbody>
            <tr>
              <td>
                <label htmlFor="cm-comment">Comment</label>
              </td>
              <td>
                <input
                  id="cm-comment"
                  type="text"
                  value={solve.comment ?? ""}
                  onChange={(e) => props.onComment(e.target.value)}
                />
              </td>
            </tr>
            <tr>
              <td>
                <a
                  className="cm-link"
                  href={algUrl}
                  onClick={(e) => {
                    e.preventDefault();
                    props.onOpenUrl(algUrl);
                  }}
                >
                  scramble
                </a>
              </td>
              <td>
                <input type="text" readOnly value={solve.scramble} aria-label="Scramble" />
              </td>
            </tr>
            <tr>
              <td>Date</td>
              <td>
                <input type="text" readOnly value={date} aria-label="Date" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
        <input type="button" value="1-solve stat." onClick={props.onOneSolve} />
        <input type="button" value="Retry" onClick={props.onRetry} />
      </div>
    </div>
  );
}
