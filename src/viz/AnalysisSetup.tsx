import type { Finding } from "../analysis/cameraCheck";
import type { KitPart, KitSource } from "../analysis/kit";
import type { SetupFolder } from "../analysis/siteFiles";

export interface SetupPart {
  part: KitPart;
  label: string;
  accept: string;
  from: KitSource | null;
}

const FROM = { kept: "kept", site: "from this site", folder: "from the setup folder" } as const;

export function AnalysisSetup(props: {
  problem: string | null;
  parts: SetupPart[];
  folder: SetupFolder | null;
  timing: { keepsUp: boolean; text: string } | "timing" | null;
  canTime: boolean;
  check: Finding[] | "looking" | null;
  canCheck: boolean;
  note: string | null;
  onPick: (part: KitPart, file: File) => void;
  onTime: () => void;
  onCheck: () => void;
  onClose: () => void;
}) {
  const { problem, timing, check, folder } = props;
  return (
    <div className="cm-dialog cm-dialog-option" role="dialog" aria-modal="true" aria-label="Solve analysis">
      <div className="cm-title">Solve analysis</div>
      <div style={{ flex: 1, overflow: "auto" }}>
        <table className="cm-opttable">
          <tbody>
            <tr>
              <th>Files: these load by themselves; pick your own only to replace them</th>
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
            {folder && !problem && (
              <tr>
                <td className="cm-help">
                  {folder.found ? "Setup folder" : "Setup folder not found"}: {folder.path}
                </td>
              </tr>
            )}
            {props.note && (
              <tr>
                <td className="cm-help">{props.note}</td>
              </tr>
            )}
            <tr>
              <th>Camera</th>
            </tr>
            <tr className="cm-shade">
              <td>
                {props.canCheck
                  ? "Hold the cube white on top, green facing you, still in front of the camera, and press Check camera. It looks for 2 seconds, says what to change, and learns where the camera is."
                  : "Open the camera to check where it is."}
              </td>
            </tr>
            {check === "looking" && (
              <tr>
                <td>Looking for 2 seconds…</td>
              </tr>
            )}
            {Array.isArray(check) && (
              <tr>
                <td>
                  <ul className="cm-check" aria-label="Camera check">
                    {check.map(({ good, text }) => (
                      <li key={text} className={good ? "cm-check-good" : "cm-check-fix"}>
                        <b>{good ? "OK:" : "Fix:"}</b> <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                </td>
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
          value="Check camera"
          disabled={!props.canCheck || check === "looking" || problem !== null}
          onClick={props.onCheck}
        />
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
