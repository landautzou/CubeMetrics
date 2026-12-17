import { useEffect, useRef } from "react";

/** cstimer's "Current Round Statistics": read-only text, all selected, with OK / Export CSV / Copy. */
export function RoundStatsDialog(props: { text: string; onCopy: (text: string) => void; onExportCsv: () => void; onClose: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, [props.text]);
  return (
    <div className="cm-dialog cm-dialog-stats" role="dialog" aria-modal="true" aria-label="Current Round Statistics">
      <div className="cm-title">Current Round Statistics</div>
      <textarea ref={ref} readOnly value={props.text} spellCheck={false} aria-label="Current Round Statistics" />
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
        <input type="button" value="Export CSV" onClick={props.onExportCsv} />
        <input type="button" value="Copy" onClick={() => props.onCopy(props.text)} />
      </div>
    </div>
  );
}
