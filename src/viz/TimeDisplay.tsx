import type { Settings } from "../settings/settings";

type Average = { kind: "ao5" | "ao12"; text: string };

/** cstimer draws "20." full size and the decimals smaller. Letters fall back to Arial. */
function TimeText({ text, small }: { text: string; small: boolean }) {
  const m = /^(.*\.)(\d+)(\+?)$/.exec(text);
  if (!small || !m) return <>{text}</>;
  return (
    <>
      {m[1]}
      <span className="cm-adp" data-testid="decimals">
        {m[2]}
      </span>
      {m[3]}
    </>
  );
}

/**
 * The time, centred between the left column and the net. The comparison
 * hangs off its right; an invisible copy on its left keeps the time centred.
 * The average lines sit under the time and comparison together.
 */
export function TimeDisplay(props: {
  text: string;
  cue: "none" | "holding" | "ready";
  smallDecimals: boolean;
  diff: { text: string; sign: number; mode: Settings["showDiff"] } | null;
  averages: Average[];
  inspectionIcon: boolean;
  onAverage: (kind: Average["kind"]) => void;
}) {
  const { diff } = props;
  const color = diff === null || diff.sign === 0 || diff.mode === "b" ? undefined : (diff.sign < 0) === (diff.mode === "rg") ? "var(--t4)" : "var(--t5)";
  return (
    <main className="cm-timer-area">
      <div className="cm-timer">
        {diff && (
          <span className="cm-diff cm-ghost" aria-hidden="true">
            {diff.text}
          </span>
        )}
        <span className="cm-time">
          <span className={`cue-${props.cue}`} data-testid="time">
            <TimeText text={props.text} small={props.smallDecimals} />
          </span>
          {props.inspectionIcon && (
            <span className="cm-insp icon" data-testid="inspection-icon" aria-hidden="true">
              {""}
            </span>
          )}
        </span>
        {diff && (
          <span data-testid="diff" className={`cm-diff ${diff.sign < 0 ? "faster" : diff.sign > 0 ? "slower" : "same"}`} style={{ color }}>
            {diff.text}
          </span>
        )}
        {props.averages.length > 0 && (
          <div className="cm-avg">
            {props.averages.map((a) => (
              <span key={a.kind} className="cm-click" onClick={() => props.onAverage(a.kind)}>
                {a.text}
              </span>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
