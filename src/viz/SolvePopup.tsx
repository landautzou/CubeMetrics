import type { Penalty, Solve } from "../stats/stats";
import { formatDate, formatSolve } from "../app/format";

export function SolvePopup(props: {
  number: number;
  solve: Solve;
  onPenalty: (p: Penalty) => void;
  onDelete: () => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { number, solve } = props;
  return (
    <div className="backdrop" onClick={props.onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Solve ${number}`} className="popup" onClick={(e) => e.stopPropagation()}>
        <div className="popup-title">
          <strong>#{number}</strong>
          <span data-testid="popup-time">{formatSolve(solve)}</span>
        </div>
        <div className="popup-penalties">
          <div role="group" aria-label="Penalty">
            {(["OK", "+2", "DNF"] as const).map((p) => (
              <button key={p} type="button" className="link" aria-pressed={solve.penalty === p} onClick={() => props.onPenalty(p)}>
                {p}
              </button>
            ))}
          </div>
          <button type="button" className="link delete" aria-label="Delete" title="Delete this solve" onClick={props.onDelete}>
            X
          </button>
        </div>
        <div className="popup-scramble">{solve.scramble}</div>
        <div className="popup-date">{formatDate(solve.date)}</div>
        <div className="popup-actions">
          <button type="button" className="link" onClick={props.onRetry}>
            Retry
          </button>
          <button type="button" className="link" data-testid="popup-ok" onClick={props.onClose}>
            OK
          </button>
        </div>
      </div>
    </div>
  );
}
