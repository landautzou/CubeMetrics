import { Fragment, useState } from "react";
import { formatAverage, formatSingle, type TimeFormat } from "../stats/format";
import type { CaseKey } from "../storage/solveStore";
import { CROSS, caseFor, type CaseSet } from "../training/cases";
import { byCase, type Try } from "../training/tries";
import { CasePicture } from "./CasePicture";

type Show = CaseSet | typeof CROSS | "all";
const SHOWS: readonly [Show, string][] = [
  ["all", "All"],
  ["PLL", "PLL"],
  ["OLL", "OLL"],
  ["F2L", "F2L"],
  [CROSS, "Cross"],
];

const setOf = (key: CaseKey): Show => caseFor(key)?.set ?? CROSS;
const day = (at: number) => new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });

export function PracticeTimes(props: {
  tries: readonly Try[];
  format: TimeFormat;
  opensOn: Show;
  onRemove: (one: Try) => void;
  onClose: () => void;
}) {
  const { tries, format } = props;
  const [show, setShow] = useState(props.opensOn);
  const shown = byCase(tries).filter(({ key }) => show === "all" || setOf(key) === show);
  const [open, setOpen] = useState<CaseKey | null>(shown[0]?.key ?? null);
  return (
    <div className="cm-dialog cm-dialog-tries" role="dialog" aria-modal="true" aria-label="Practice times">
      <div className="cm-title">Practice times</div>
      <div className="cm-train-words" role="group" aria-label="Show">
        {SHOWS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)}>
            {name}
          </button>
        ))}
      </div>
      <div className="cm-tries">
        {shown.length === 0 ? (
          <p>No times here yet. Each try in Practice is kept.</p>
        ) : (
          <table>
            <thead>
              <tr>
                {["Case", "Tries", "Best", "Mean", "Last 5"].map((name) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ key, tries: own, best, mean, lately }) => {
                const picture = caseFor(key);
                const isOpen = open === key;
                return (
                  <Fragment key={key}>
                    <tr>
                      <th scope="row">
                        <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : key)}>
                          {picture && <CasePicture of={picture} />}
                          {key}
                        </button>
                      </th>
                      <td>{own.length}</td>
                      <td>{best === null ? "–" : formatSingle(best, format)}</td>
                      <td>{formatAverage(mean, format)}</td>
                      <td>{formatAverage(lately, format)}</td>
                    </tr>
                    {isOpen && (
                      <tr className="cm-tries-own">
                        <td colSpan={5}>
                          <ul aria-label={`Times for ${key}`}>
                            {own.map((one) => (
                              <li key={one.at}>
                                <b>
                                  {one.dnf ? `DNF (${formatSingle(one.ms, format)})` : formatSingle(one.ms, format)}
                                </b>{" "}
                                <small>{day(one.at)}</small>
                                <button
                                  type="button"
                                  aria-label={`Delete ${formatSingle(one.ms, format)}`}
                                  title="Delete (Ctrl+Z undoes it)"
                                  onClick={() => props.onRemove(one)}
                                >
                                  ×
                                </button>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <div className="cm-buttons">
        <input type="button" value="OK" onClick={props.onClose} />
      </div>
    </div>
  );
}
