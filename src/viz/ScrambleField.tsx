import { useRef, useState } from "react";
import { compareEdit, readScramble, startUnseen, type EditMatch } from "../analysis/scrambleMatch";
import type { AnalysisRecord } from "../storage/solveStore";

const LOST = "Can't be compared: the camera did not follow this solve to its end.";
const UNSEEN = "Can't be compared: the camera did not see the start of this solve.";
const UNSURE = "Can't be compared: the camera was not sure how this solve ended.";

function verdict(match: EditMatch, record: AnalysisRecord | null): string {
  if (match === "mismatch") return "Analysis failed: this scramble doesn't match the video.";
  if (match === "unknown" && record && startUnseen(record)) return UNSEEN;
  if (match === "unknown") return record?.outcome === "full" ? UNSURE : LOST;
  return `Matches the video: ${match}.`;
}

export function ScrambleField(props: {
  scramble: string;
  first: string | undefined;
  wrong: boolean;
  record: AnalysisRecord | null;
  onChange: (scramble: string) => void;
}) {
  const { scramble, first, record } = props;
  const [draft, setDraft] = useState(scramble);
  const [problem, setProblem] = useState<string | null>(null);
  const untouched = useRef(true);
  const changed = draft !== scramble;
  const put = (text: string) => {
    setDraft(text);
    setProblem(null);
  };
  const save = () => {
    const read = readScramble(draft);
    if (!read.ok) return setProblem(read.problem);
    put(read.scramble);
    if (read.scramble !== scramble) props.onChange(read.scramble);
  };
  const match = first === undefined ? null : compareEdit(first, scramble, record);
  return (
    <div className="cm-scramble-field">
      <textarea
        rows={2}
        aria-label="Scramble"
        spellCheck={false}
        value={draft}
        onBlur={() => (untouched.current = true)}
        onClick={(e) => {
          if (untouched.current) e.currentTarget.select();
          untouched.current = false;
        }}
        onChange={(e) => put(e.currentTarget.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (changed) save();
        }}
      />
      {changed && (
        <div className="cm-scramble-buttons">
          <button type="button" onClick={save}>
            Save scramble
          </button>
          <button type="button" onClick={() => put(scramble)}>
            Cancel
          </button>
        </div>
      )}
      {problem !== null && (
        <div className="cm-wrong-note" role="alert">
          {problem}
        </div>
      )}
      {!changed && match !== null && (
        <div className="cm-scramble-match">
          <span className={match === "mismatch" ? "cm-wrong-note" : "cm-match-note"} role="status">
            {verdict(match, record)}
          </span>
          <button type="button" className="cm-linkbtn cm-link" title={first} onClick={() => props.onChange(first!)}>
            Put back the first scramble
          </button>
        </div>
      )}
      {!changed && match === null && props.wrong && record?.start === undefined && (
        <div className="cm-wrong-note">Wrong scramble</div>
      )}
    </div>
  );
}
