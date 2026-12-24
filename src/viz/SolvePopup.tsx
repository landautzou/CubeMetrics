import { useRef } from "react";
import { PENALTIES, type Penalty, type Solve } from "../stats/stats";
import { formatDate, formatSolve, type TimeFormat } from "../stats/format";
import { Analysis, type AnalysisProps } from "./Analysis";
import { ScrambleField } from "./ScrambleField";

export type PopupReview = Omit<AnalysisProps, "scramble" | "edited" | "onDownloadVideo">;

const selectAll = (e: { currentTarget: HTMLInputElement }) => e.currentTarget.select();

function Copyable(props: { label: string; value: string }) {
  return (
    <input type="text" readOnly value={props.value} aria-label={props.label} onClick={selectAll} onFocus={selectAll} />
  );
}

export interface PopupVideo {
  size: string | null;
  canAttach: boolean;
  onAttach: (file: File) => void;
  onDownload: () => void;
  onDelete: () => void;
}

function VideoField({ video, shown }: { video: PopupVideo; shown: boolean }) {
  const picker = useRef<HTMLInputElement>(null);
  if (video.size !== null)
    return (
      <>
        <span aria-label="Video">{video.size}</span>{" "}
        {!shown && (
          <>
            <input type="button" value="Download" onClick={video.onDownload} />{" "}
          </>
        )}
        <input type="button" value="Delete video" onClick={video.onDelete} />
      </>
    );
  return (
    <>
      <span aria-label="Video">none</span>
      {video.canAttach && (
        <>
          {" "}
          <input type="button" value="Attach video" onClick={() => picker.current?.click()} />
          <input
            ref={picker}
            type="file"
            accept="video/*"
            hidden
            onChange={(e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (file) video.onAttach(file);
            }}
          />
        </>
      )}
    </>
  );
}

export function SolvePopup(props: {
  number: number;
  solve: Solve;
  video: PopupVideo;
  review: PopupReview | null;
  format: TimeFormat;
  onPenalty: (p: Penalty) => void;
  onComment: (comment: string) => void;
  onScramble: (scramble: string) => void;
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
  const { review } = props;
  const reconstruction =
    review?.record && review.record.moves.length > 0
      ? [...review.record.hold, ...review.record.moves.map((m) => m.move)].join(" ")
      : null;
  const record = review?.record ?? null;
  const drawn = record !== null && record.moves.length + record.steps.length > 0;
  const reviewed = review !== null && (drawn || review.video !== null || record?.outcome === "failed");
  const size = drawn ? " cm-dialog-review" : reviewed ? " cm-dialog-compact" : "";
  return (
    <div
      className={`cm-dialog cm-dialog-solve${size}`}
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
            {PENALTIES.map((p) => (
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
                <ScrambleField
                  key={solve.scramble}
                  scramble={solve.scramble}
                  first={solve.firstScramble}
                  wrong={solve.wrongScramble === true}
                  record={record}
                  onChange={props.onScramble}
                />
              </td>
            </tr>
            {reconstruction !== null && (
              <tr>
                <td>Reconstruction</td>
                <td>
                  <Copyable label="Reconstruction" value={reconstruction} />
                </td>
              </tr>
            )}
            <tr>
              <td>Date</td>
              <td>
                <Copyable label="Date" value={date} />
              </td>
            </tr>
            <tr>
              <td>Video</td>
              <td className="cm-solve-video">
                <VideoField video={props.video} shown={reviewed && review.video !== null} />
              </td>
            </tr>
          </tbody>
        </table>
        {reviewed && (
          <Analysis
            {...review}
            scramble={solve.scramble}
            edited={solve.firstScramble !== undefined}
            onDownloadVideo={props.video.onDownload}
          />
        )}
      </div>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
        <input type="button" value="1-solve stat." onClick={props.onOneSolve} />
        <input
          type="button"
          className="cm-retry"
          value="Retry scramble"
          title="Time this scramble again as a new solve"
          onClick={props.onRetry}
        />
      </div>
    </div>
  );
}
