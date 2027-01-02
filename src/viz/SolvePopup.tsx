import { useLayoutEffect, useRef, useState } from "react";
import type { Penalty, Solve } from "../stats/stats";
import { sessionOf } from "../stats/sessions";
import { formatDate, formatStatSolve, type TimeFormat } from "../stats/format";
import { Analysis, type AnalysisProps } from "./Analysis";
import { ScrambleField } from "./ScrambleField";

export type PopupReview = Omit<
  AnalysisProps,
  "scramble" | "edited" | "penalty" | "videoShown" | "onVideoShown" | "opensOn"
>;

const LONG_TIME = 7;

const selectAll = (e: { currentTarget: HTMLTextAreaElement }) => e.currentTarget.select();

function Copyable(props: { label: string; value: string; rows: number }) {
  return (
    <textarea
      readOnly
      rows={props.rows}
      value={props.value}
      aria-label={props.label}
      spellCheck={false}
      onClick={selectAll}
      onFocus={selectAll}
    />
  );
}

export interface PopupVideo {
  size: string | null;
  canAttach: boolean;
  onAttach: (file: File) => void;
  onDownload: () => void;
  onDelete: () => void;
}

function AttachVideo({ onAttach }: { onAttach: (file: File) => void }) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" onClick={() => picker.current?.click()}>
        Attach video
      </button>
      <input
        ref={picker}
        type="file"
        accept="video/*"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (file) onAttach(file);
        }}
      />
    </>
  );
}

function VideoField({ video, onShow }: { video: PopupVideo; onShow: (() => void) | null }) {
  if (video.size === null)
    return (
      <>
        <dt>Video</dt>
        <dd className="cm-solve-video">{video.canAttach ? <AttachVideo onAttach={video.onAttach} /> : "none"}</dd>
      </>
    );
  return (
    <>
      <dt>Video ({video.size})</dt>
      <dd className="cm-solve-video">
        <button type="button" disabled={!onShow} onClick={() => onShow?.()}>
          Show
        </button>
        <button type="button" onClick={video.onDownload}>
          Download
        </button>
        <button type="button" aria-label="Delete video" onClick={video.onDelete}>
          Delete
        </button>
      </dd>
    </>
  );
}

function inkShift(digits: string, font: string): number {
  const pen = document.createElement("canvas").getContext("2d");
  if (!pen) return 0;
  pen.font = font;
  const ink = pen.measureText(digits);
  return (ink.width - ink.actualBoundingBoxRight + ink.actualBoundingBoxLeft) / 200;
}

function BigTime({ text }: { text: string }) {
  const [shift, setShift] = useState(0);
  const line = useRef<HTMLDivElement>(null);
  const digits = text.replace(/[^\d.:]/g, "");
  useLayoutEffect(() => {
    let live = true;
    const font = `100px ${getComputedStyle(line.current!).fontFamily}`;
    const centre = () => live && setShift(inkShift(digits, font));
    centre();
    document.fonts?.load(font, digits).then(centre, () => {});
    return () => {
      live = false;
    };
  }, [digits]);
  return (
    <div
      ref={line}
      className="cm-solve-time"
      data-testid="popup-time"
      data-long={digits.length > LONG_TIME || undefined}
    >
      <span style={{ left: `${shift}em` }}>
        {text.startsWith("DNF") && <span className="cm-dnf">DNF</span>}
        {digits}
        {text.endsWith("+") && <span className="cm-plus">+</span>}
      </span>
    </div>
  );
}

const PAGES = { analysis: "Analysis", solve: "Solve" } as const;
type Page = keyof typeof PAGES;

export function SolvePopup(props: {
  number: number;
  solve: Solve;
  video: PopupVideo;
  review: PopupReview | null;
  format: TimeFormat;
  opensOn?: number;
  sessions: readonly string[];
  onSession: (name: string) => void;
  onPenalty: (p: Penalty) => void;
  onComment: (comment: string) => void;
  onScramble: (scramble: string) => void;
  onDelete: () => void;
  onCopy: (text: string) => void;
  onOpenUrl: (url: string) => void;
  onRetry: () => void;
  onClose: () => void;
}) {
  const { solve, format, review } = props;
  const record = review?.record ?? null;
  const analysed =
    review !== null && ((record?.steps.length ?? 0) > 0 || review.video !== null || record?.outcome === "failed");
  const [asked, setAsked] = useState<Page>(analysed ? "analysis" : "solve");
  const [videoShown, setVideoShown] = useState(false);
  const page: Page = analysed ? asked : "solve";
  return (
    <div
      className="cm-dialog cm-dialog-solve"
      data-page={page}
      role="dialog"
      aria-modal="true"
      aria-label={`Solve No. ${props.number}`}
    >
      <div className="cm-title">Solve No. {props.number}</div>
      <div className="cm-pages" role="tablist">
        {(Object.keys(PAGES) as Page[]).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={page === name}
            disabled={name === "analysis" && !analysed}
            onClick={() => setAsked(name)}
          >
            {PAGES[name]}
          </button>
        ))}
      </div>
      <div className="cm-solve-body">
        {page === "solve" ? (
          <SolvePage
            {...props}
            time={formatStatSolve(solve, format)}
            onShowVideo={
              review?.video
                ? () => {
                    setVideoShown(true);
                    setAsked("analysis");
                  }
                : null
            }
          />
        ) : (
          <Analysis
            {...review!}
            scramble={solve.scramble}
            edited={solve.firstScramble !== undefined}
            penalty={solve.penalty}
            videoShown={videoShown}
            onVideoShown={setVideoShown}
            opensOn={props.opensOn ?? null}
          />
        )}
      </div>
      <div className="cm-solve-foot">
        <button type="button" className="cm-solve-ok" onClick={props.onClose}>
          OK
        </button>
        <div role="group" aria-label="Penalty">
          {(["+2", "DNF"] as const).map((penalty) => {
            const on = solve.penalty === penalty;
            return (
              <button
                key={penalty}
                type="button"
                aria-pressed={on}
                onClick={() => props.onPenalty(on ? "OK" : penalty)}
              >
                {penalty}
              </button>
            );
          })}
        </div>
        <button type="button" title="Time this scramble again as a new solve" onClick={props.onRetry}>
          Retry scramble
        </button>
      </div>
    </div>
  );
}

function SolvePage(
  props: Pick<
    Parameters<typeof SolvePopup>[0],
    | "solve"
    | "video"
    | "review"
    | "sessions"
    | "onSession"
    | "onComment"
    | "onScramble"
    | "onDelete"
    | "onCopy"
    | "onOpenUrl"
  > & { time: string; onShowVideo: (() => void) | null },
) {
  const { solve, time } = props;
  const date = formatDate(solve.date);
  const algUrl = `https://alg.cubing.net/?setup=${encodeURIComponent(solve.scramble)}`;
  const record = props.review?.record;
  const reconstruction = record && record.moves.length > 0 ? [...record.hold, ...record.moves.map((m) => m.move)] : [];
  return (
    <div className="cm-solve-page">
      <BigTime text={time} />
      <dl>
        <dt>
          <label htmlFor="cm-comment">Comment</label>
        </dt>
        <dd>
          <input
            id="cm-comment"
            type="text"
            value={solve.comment ?? ""}
            onChange={(e) => props.onComment(e.target.value)}
          />
        </dd>
        <dt>
          <a
            className="cm-link"
            href={algUrl}
            title="Open it on alg.cubing.net"
            onClick={(e) => {
              e.preventDefault();
              props.onOpenUrl(algUrl);
            }}
          >
            Scramble
          </a>
        </dt>
        <dd>
          <ScrambleField
            key={solve.scramble}
            scramble={solve.scramble}
            first={solve.firstScramble}
            wrong={solve.wrongScramble === true}
            record={record ?? null}
            onChange={props.onScramble}
          />
        </dd>
        {reconstruction.length > 0 && (
          <>
            <dt>Reconstruction</dt>
            <dd>
              <Copyable label="Reconstruction" value={reconstruction.join(" ")} rows={1} />
            </dd>
          </>
        )}
        {props.sessions.length > 1 && (
          <>
            <dt>
              <label htmlFor="cm-solve-session">Session</label>
            </dt>
            <dd>
              <select
                id="cm-solve-session"
                value={sessionOf(solve)}
                onChange={(e) => props.onSession(e.currentTarget.value)}
              >
                {props.sessions.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </dd>
          </>
        )}
        <dt>Date</dt>
        <dd className="cm-solve-date">
          <span>{date}</span>
          <button
            type="button"
            className="cm-linkbtn cm-link"
            aria-label="Copy"
            onClick={() => props.onCopy(`${time}   ${solve.scramble}   @${date}`)}
          >
            Copy
          </button>
          <button type="button" className="cm-linkbtn cm-link" aria-label="Delete" onClick={props.onDelete}>
            Delete solve
          </button>
        </dd>
        <VideoField video={props.video} onShow={props.onShowVideo} />
      </dl>
    </div>
  );
}
