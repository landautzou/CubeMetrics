import { useMemo, type CSSProperties } from "react";
import { formatDiff, formatSingle, type TimeFormat } from "../stats/format";
import type { CaseKey } from "../storage/solveStore";
import { compared, type Attempt } from "../training/attempt";
import { CROSS, caseFor, type CaseSet } from "../training/cases";
import type { CaseTime, CaseTimes } from "../training/progress";
import { sameWay, slipIn, type Way } from "../training/ways";
import { CasePicture } from "./CasePicture";

const PLAIN: TimeFormat = { milli: false, format: "h" };
const seconds = (ms: number) => formatSingle(ms, PLAIN);

const GUIDES: Record<CaseSet, string> = {
  PLL: "https://jperm.net/algs/pll",
  OLL: "https://jperm.net/algs/oll",
  F2L: "https://jperm.net/3x3/cfop/f2l",
};

function Case({ name, way }: { name: CaseKey; way: Way | null }) {
  return (
    <div className="cm-train-shown">
      {way && <CasePicture of={way.one} />}
      <h2>{name}</h2>
    </div>
  );
}

function Moves({ way, cross }: { way: Way | null; cross: string }) {
  const { one, own, suggested } = way ?? { one: null, own: false, suggested: null };
  return (
    <div className="cm-train-moves">
      <h3>{one === null ? "Shortest cross" : own ? "Your moves" : "Moves"}</h3>
      <p>{one?.moves ?? cross}</p>
      {suggested && (
        <>
          <h3>Suggested: {suggested.because}</h3>
          <p className="cm-train-suggested">{suggested.moves}</p>
        </>
      )}
      {one && (
        <a className="cm-link" href={GUIDES[one.set]} target="_blank" rel="noreferrer">
          Learn it on J Perm's page
        </a>
      )}
    </div>
  );
}

function Made({ moves, slip }: { moves: readonly string[]; slip: number | null }) {
  return (
    <div className="cm-train-moves cm-train-made">
      <h3>{slip === null ? "This try" : "This try, with the first wrong turn in red"}</h3>
      <p>
        {moves.map((move, i) => (
          <span key={i}>{i === slip ? <mark className="cm-slip">{move}</mark> : move} </span>
        ))}
      </p>
    </div>
  );
}

function Result({ attempt, way, inSolves }: { attempt: Attempt; way: Way | null; inSolves: CaseTime | undefined }) {
  const { seen } = attempt;
  if (seen.kind === "reading") return <p role="status">Reading your turns…</p>;
  const expected = way?.one.moves ?? attempt.moves;
  if (seen.kind === "unread")
    return (
      <>
        <p role="status">{seen.reason}</p>
        {seen.moves && way && (
          <Made moves={seen.moves} slip={slipIn(seen.moves, [expected, caseFor(attempt.key)?.moves ?? expected])} />
        )}
      </>
    );
  const comparison = compared(attempt, inSolves);
  return (
    <>
      {seen.kind === "read" && !sameWay(seen.moves.join(" "), expected) && <Made moves={seen.moves} slip={null} />}
      <dl className="cm-train-result">
        <dt>{seen.kind === "read" ? "Turning" : "Whole time"}</dt>
        <dd>
          {seconds(seen.kind === "read" ? seen.turn : attempt.ms)}
          {comparison && (
            <b className={comparison.difference > 0 ? "cm-slower" : "cm-faster"}>
              {formatDiff(comparison.difference, PLAIN)}
            </b>
          )}
        </dd>
        <dt>In solves</dt>
        <dd>{inSolves ? `${seconds(inSolves.turn)} turning, average of ${inSolves.count}` : "not met yet"}</dd>
      </dl>
    </>
  );
}

export function TrainPanel(props: {
  task: { key: CaseKey; moves: string } | null;
  last: Attempt | null;
  times: CaseTimes;
  showMoves: boolean;
  wayOf: (key: CaseKey) => Way | null;
  style: CSSProperties | undefined;
  onShowMoves: (wanted: boolean) => void;
  onAgain: () => void;
}) {
  const { task, last, showMoves, wayOf } = props;
  const next = showMoves ? task : null;
  const nextKey = next?.key ?? null;
  const lastKey = last?.key ?? null;
  const nextWay = useMemo(() => (nextKey === null ? null : wayOf(nextKey)), [wayOf, nextKey]);
  const lastWay = useMemo(() => (lastKey === null ? null : wayOf(lastKey)), [wayOf, lastKey]);
  return (
    <aside className="cm-train-panel cm-board" aria-label="This case" style={props.style}>
      <section aria-label="Next try">
        {next && <Case name={next.key} way={nextWay} />}
        <button
          type="button"
          role="switch"
          className="cm-switch"
          aria-checked={showMoves}
          onClick={() => props.onShowMoves(!showMoves)}
        >
          Show moves
          <span aria-hidden="true" />
        </button>
        {next && <Moves way={nextWay} cross={next.moves} />}
        {!showMoves && !last && (
          <p>{task?.key === CROSS ? "The shortest cross" : "The case and its moves"} show here after each try.</p>
        )}
      </section>
      {last && (
        <section aria-label="Last try">
          {next ? (
            <h2 className="cm-train-last">Last try: {last.key}</h2>
          ) : (
            <>
              <Case name={last.key} way={lastWay} />
              <Moves way={lastWay} cross={last.moves} />
            </>
          )}
          {next && last.key === CROSS && <Moves way={null} cross={last.moves} />}
          <Result attempt={last} way={lastWay} inSolves={props.times.get(last.key)} />
          <button type="button" className="cm-train-again" onClick={props.onAgain}>
            Same again
          </button>
        </section>
      )}
    </aside>
  );
}
