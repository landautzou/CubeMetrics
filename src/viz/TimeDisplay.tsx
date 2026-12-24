import type { CSSProperties, ReactNode } from "react";
import type { Settings } from "../settings/settings";

const LONG_TIME = 7;

type Average = { kind: "ao5" | "ao12"; time: string };

export function TimeText({ text, small }: { text: string; small: boolean }) {
  if (text.includes("DNF"))
    return text.split(/(DNF)/).map((part, i) =>
      part === "DNF" ? (
        <span key={i} className="cm-dnf">
          DNF
        </span>
      ) : (
        part
      ),
    );
  const [, before, whole, decimals, after] = /^(\+?)(.*?)((?<=\.)\d+)?(\+?)$/.exec(text)!;
  return (
    <>
      {before && <span className="cm-plus cm-plus-before">+</span>}
      {whole}
      {small && decimals ? (
        <span className="cm-adp" data-testid="decimals">
          {decimals}
        </span>
      ) : (
        decimals
      )}
      {after && <span className="cm-plus cm-plus-after">+</span>}
    </>
  );
}

export function TimeDisplay(props: {
  text: string;
  cue: "none" | "holding" | "ready";
  smallDecimals: boolean;
  diff: { text: string; sign: number; mode: Settings["showDiff"] } | null;
  averages: Average[];
  inspectionIcon: boolean;
  onAverage: (kind: Average["kind"]) => void;
  averagesStyle: CSSProperties | undefined;
  roomBelow: boolean;
  children?: ReactNode;
}) {
  const { diff } = props;
  const color =
    diff === null || diff.sign === 0 || diff.mode === "b"
      ? undefined
      : diff.sign < 0 === (diff.mode === "rg")
        ? "var(--t4)"
        : "var(--t5)";
  return (
    <main className={`cm-timer-area${props.roomBelow ? " cm-room-below" : ""}`}>
      <div className="cm-timer" data-long={props.text.length > LONG_TIME || undefined}>
        {diff && (
          <span className="cm-diff cm-ghost" aria-hidden="true">
            {diff.text}
          </span>
        )}
        <span className="cm-time">
          <span className={`cue-${props.cue}`} data-testid="time">
            <TimeText text={props.text} small={props.smallDecimals} />
          </span>
          {props.cue === "ready" && (
            <>
              <span className="cm-ready-bar cm-ready-left" data-testid="ready-bar" aria-hidden="true" />
              <span className="cm-ready-bar cm-ready-right" data-testid="ready-bar" aria-hidden="true" />
            </>
          )}
          {props.inspectionIcon && (
            <span className="cm-insp icon" data-testid="inspection-icon" aria-hidden="true">
              {""}
            </span>
          )}
        </span>
        {diff && (
          <span
            data-testid="diff"
            className={`cm-diff ${diff.sign < 0 ? "faster" : diff.sign > 0 ? "slower" : "same"}`}
            style={{ color }}
          >
            {diff.text}
          </span>
        )}
        {props.averages.length > 0 && (
          <div className="cm-avg" style={props.averagesStyle}>
            {props.averages.map((a) => (
              <span key={a.kind} className="cm-click" onClick={() => props.onAverage(a.kind)}>
                <span className="cm-avg-name">{a.kind}:</span>{" "}
                <span className="cm-avg-time">
                  <TimeText text={a.time} small={false} />
                </span>
              </span>
            ))}
          </div>
        )}
      </div>
      {props.roomBelow && <div className="cm-under-time">{props.children}</div>}
    </main>
  );
}
