import type { KitPart } from "../analysis/kit";

export interface SetupPart {
  part: KitPart;
  label: string;
  accept: string;
  from: "kept" | "site" | null;
}

const FROM = { kept: "kept", site: "from this site" } as const;

export function AnalysisSetup(props: {
  problem: string | null;
  parts: SetupPart[];
  timing: { keepsUp: boolean; text: string } | "timing" | null;
  canTime: boolean;
  note: string | null;
  onPick: (part: KitPart, file: File) => void;
  onTime: () => void;
  onClose: () => void;
}) {
  const { problem, timing } = props;
  return (
    <div className="cm-dialog cm-dialog-option" role="dialog" aria-modal="true" aria-label="Solve analysis">
      <div className="cm-title">Solve analysis</div>
      <div style={{ flex: 1, overflow: "auto" }}>
        <table className="cm-opttable">
          <tbody>
            <tr>
              <th>Files: this site's own are used; pick your own only to replace them</th>
            </tr>
            {problem ? (
              <tr className="cm-shade">
                <td>Solves can't be analysed here: {problem}</td>
              </tr>
            ) : (
              props.parts.map(({ part, label, accept, from }, i) => (
                <tr key={part} className={i % 2 ? "" : "cm-shade"}>
                  <td>
                    <span>{label}</span>:{" "}
                    {from ? FROM[from] : part === "algorithms" ? "not chosen, optional" : "not chosen"}{" "}
                    <input
                      type="file"
                      accept={accept}
                      aria-label={`Choose ${label}`}
                      onChange={(e) => {
                        const file = e.currentTarget.files?.[0];
                        e.currentTarget.value = "";
                        if (file) props.onPick(part, file);
                      }}
                    />
                  </td>
                </tr>
              ))
            )}
            {props.note && (
              <tr>
                <td className="cm-help">{props.note}</td>
              </tr>
            )}
            <tr>
              <th>Speed</th>
            </tr>
            <tr className="cm-shade">
              <td>
                {timing === "timing"
                  ? "Timing the reader…"
                  : timing === null
                    ? "The reader has not been timed."
                    : timing.text}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
        <input
          type="button"
          value="Time the reader"
          disabled={!props.canTime || timing === "timing" || problem !== null}
          onClick={props.onTime}
        />
      </div>
    </div>
  );
}
