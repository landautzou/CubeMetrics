import { formatAverage, formatSingle, type TimeFormat } from "../stats/format";
import type { Cause, Drill, Good, Loss, Period, Recap as Found, TimeLoss } from "../training/recap";
import { STEPS, seconds } from "./Analysis";

const s = (ms: number) => `${seconds(ms)}\u00a0s`;
const shows = (ms: number) => seconds(ms) !== "0.00";

const PERIOD_NAMES: [Period, string][] = [
  ["today", "Today"],
  ["25", "Last 25"],
  ["50", "Last 50"],
];

const CAUSE_NAMES: Record<Cause, string> = {
  recognition: "recognition",
  pauses: "pauses",
  turns: "unnecessary turns",
};
const DRILL_BECAUSE: Record<Cause, (what: string) => string> = {
  recognition: (what) => `The ${what} you were slowest to recognize`,
  pauses: (what) => `The ${what} you paused in the most`,
  turns: (what) => `The ${what} with the most unnecessary turns`,
};
const DRILL_WHAT: Record<Exclude<Drill["set"], "cross">, string> = {
  F2L: "pairs",
  OLL: "OLL cases",
  PLL: "PLL cases",
};
const CROSS_BECAUSE = "The step that cost you the most time";

const listed = (words: readonly string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

const Tick = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M3 13l6 6L21 6" />
  </svg>
);

function Headline({ recap, period, format }: { recap: Found; period: Period; format: TimeFormat }) {
  const { count, average, usual } = recap;
  const solves = `${count} solve${count === 1 ? "" : "s"}`;
  const which = period === "today" ? `${solves} today` : count === 1 ? "Your last solve" : `Your last ${solves}`;
  if (count === 0) return <p className="cm-recap-headline">No solves today yet.</p>;
  if (average === null) return <p className="cm-recap-headline">{which}, none with a time.</p>;
  const [now, was] = [formatAverage(average, format), formatAverage(usual, format)];
  const difference = usual === null ? null : average - usual;
  return (
    <p className="cm-recap-headline">
      {which}, average <b>{now}</b>
      {difference !== null &&
        (now === was
          ? ", the same as your usual"
          : `, ${formatAverage(Math.abs(difference), format)} ${difference < 0 ? "faster" : "slower"} than your usual ${was}`)}
      .
    </p>
  );
}

function goodText(good: Good, format: TimeFormat): string {
  const average = (ms: number) => formatAverage(ms, format);
  switch (good.kind) {
    case "single":
      return `Your fastest solve so far: ${formatSingle(good.ms, format)}`;
    case "fastest":
      return `Fastest solve: ${formatSingle(good.ms, format)}`;
    case "average":
      return `Your best average of ${good.size} so far: ${average(good.ms)}`;
    case "step":
      return `${STEPS[good.step].title} took ${s(good.now)}, down from ${s(good.was)}`;
    case "faster":
      return `You got faster: ${average(good.run.first)} over the first ${good.run.size}, ${average(good.run.last)} over the last ${good.run.size}`;
    case "clean":
      return `No +2 or DNF in ${good.count} solves`;
  }
}

const LABEL_REM = 14;

function Graph({ recap }: { recap: Found }) {
  const { steps, losses, read, count } = recap;
  const lost = steps.map((step) => step.lost ?? 0);
  const most = Math.max(...lost);
  const total = lost.reduce((sum, ms) => sum + ms, 0);
  return (
    <section aria-label="Time lost in each step">
      <h3>Time lost in each step</h3>
      <p>
        {s(total)} per solve in all. A longer bar means more time lost.
        {read < count && ` The camera read ${read} of these ${count} solves.`}
      </p>
      <ol className="cm-recap-steps">
        {steps.map((step) => (
          <li key={step.step} data-most={losses.some((loss) => loss.step === step.step) || undefined}>
            <span>{STEPS[step.step].title}</span>
            {step.lost === null ? (
              <span className="cm-recap-row">
                <small>not seen</small>
              </span>
            ) : (
              <span className="cm-recap-row">
                <i style={{ width: `calc((100% - ${LABEL_REM}rem) * ${most > 0 ? step.lost / most : 0})` }} />
                <b>{s(step.lost)}</b>
                {shows(step.lost) && <small>{CAUSE_NAMES[step.mainly]}</small>}
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

function lossText({ mainly, look, turns, extra, stopped, solves }: Loss): string {
  if (mainly === "recognition") return `You look for ${s(look)} on average. A quick look takes 0.3\u00a0s.`;
  if (mainly === "pauses")
    return `You stop for half a second or more in ${stopped} of ${solves} solve${solves === 1 ? "" : "s"}.`;
  return `You make ${turns.toFixed(1)} turns on average, and ${extra.toFixed(1)} of them are not needed.`;
}

function worstText({ mainly, worst }: Loss): string {
  const solve = `See solve ${worst.solve + 1}`;
  if (mainly === "recognition") return `${solve}, where it took ${s(worst.look)}`;
  if (mainly === "pauses") return `${solve}, where you stopped for ${s(worst.pause)}`;
  return `${solve}, with ${worst.turns} turns`;
}

const alsoText = ({ causes, mainly }: Loss) => {
  const others = (Object.keys(CAUSE_NAMES) as Cause[]).filter((cause) => cause !== mainly && causes[cause] >= 50);
  if (others.length === 0) return null;
  return `Of this, ${listed([mainly, ...others].map((cause) => `${s(causes[cause])} is ${CAUSE_NAMES[cause]}`))}.`;
};

const LONGEST_LIST = 6;

function timeLossWords(loss: TimeLoss, format: TimeFormat): { title: string; text: string } {
  const average = (ms: number) => formatAverage(ms, format);
  switch (loss.kind) {
    case "slow": {
      const numbers = loss.solves.map((i) => String(i + 1));
      const which =
        numbers.length > LONGEST_LIST ? "They" : `Solve${numbers.length === 1 ? "" : "s"} ${listed(numbers)}`;
      return {
        title: numbers.length === 1 ? "One slow solve" : `${numbers.length} slow solves`,
        text: `${which} took much longer than the rest. Without ${numbers.length === 1 ? "it" : "them"} your average is ${average(loss.without)}.`,
      };
    }
    case "slowing":
      return {
        title: "Slower as you went on",
        text: `${average(loss.run.first)} over the first ${loss.run.size}, ${average(loss.run.last)} over the last ${loss.run.size}.`,
      };
    case "plusTwo":
      return {
        title: loss.count === 1 ? "One +2 penalty" : `${loss.count} +2 penalties`,
        text: "Each one adds 2 seconds to its solve.",
      };
  }
}

function LossRow(props: { lost: number; title: string; text: string; link: string | null; onLink: () => void }) {
  return (
    <li>
      <strong>{s(props.lost)}</strong>
      <div>
        <b>{props.title}</b>
        <p>{props.text}</p>
        {props.link !== null && (
          <button type="button" className="cm-linkbtn" onClick={props.onLink}>
            {props.link}
          </button>
        )}
      </div>
    </li>
  );
}

function DrillRow({ drill, crossLength, onStart }: { drill: Drill; crossLength: number; onStart: () => void }) {
  const { set, keys, mainly } = drill;
  const names = keys.map((key, i) => (i === 0 ? key : key.slice(set.length + 1)));
  return (
    <section aria-label="Practice next">
      <h3>Practice next</h3>
      <div className="cm-recap-drill">
        <div>
          <b>{set === "cross" ? `Cross in ${crossLength} turns or fewer` : listed(names)}</b>
          <p>{set === "cross" ? CROSS_BECAUSE : DRILL_BECAUSE[mainly](DRILL_WHAT[set])}</p>
        </div>
        <button type="button" onClick={onStart}>
          Start
        </button>
      </div>
    </section>
  );
}

export interface RecapProps {
  recap: Found | null;
  period: Period;
  today: number;
  format: TimeFormat;
  crossLength: number;
  onPeriod: (period: Period) => void;
  onSolve: (index: number, step?: number) => void;
  onDrill: (drill: Drill) => void;
  onClose: () => void;
}

export function Recap(props: RecapProps) {
  const { recap, period, format, onSolve } = props;
  return (
    <section className="cm-recap cm-board" aria-label="Recap">
      <header>
        <h2>Recap</h2>
        <div role="group" aria-label="Which solves">
          {PERIOD_NAMES.map(([one, name]) => (
            <button key={one} type="button" aria-pressed={one === period} onClick={() => props.onPeriod(one)}>
              {one === "today" ? `${name}, ${props.today}` : name}
            </button>
          ))}
        </div>
        <button type="button" className="cm-recap-close" aria-label="Close recap" onClick={props.onClose}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 4l16 16M20 4L4 20" />
          </svg>
        </button>
      </header>
      {recap && <Headline recap={recap} period={period} format={format} />}
      {recap && recap.count > 0 && (
        <div className="cm-recap-columns">
          <div>
            {recap.read > 0 && <Graph recap={recap} />}
            {recap.losses.length > 0 && (
              <section aria-label="Biggest losses">
                <h3>{recap.losses.length === 1 ? "Your biggest loss" : "Your two biggest losses"}</h3>
                <ol className="cm-recap-losses">
                  {recap.losses.map((loss) => (
                    <LossRow
                      key={loss.step}
                      lost={loss.lost}
                      title={`${STEPS[loss.step].title}: ${CAUSE_NAMES[loss.mainly]}`}
                      text={[lossText(loss), alsoText(loss)].filter(Boolean).join(" ")}
                      link={worstText(loss)}
                      onLink={() => onSolve(loss.worst.solve, loss.worst.part)}
                    />
                  ))}
                </ol>
              </section>
            )}
            {recap.read === 0 && (
              <section aria-label="What cost you time">
                <h3>What cost you time</h3>
                {recap.timeLosses.length === 0 && <p>Nothing stands out in these times.</p>}
                <ol className="cm-recap-losses">
                  {recap.timeLosses.map((loss) => {
                    const { solve } = loss;
                    return (
                      <LossRow
                        key={loss.kind}
                        lost={loss.lost}
                        {...timeLossWords(loss, format)}
                        link={solve === null ? null : `See solve ${solve + 1}`}
                        onLink={() => solve !== null && onSolve(solve)}
                      />
                    );
                  })}
                </ol>
              </section>
            )}
          </div>
          <div>
            {recap.good.length > 0 && (
              <section aria-label="Went well">
                <h3>Went well</h3>
                <ul>
                  {recap.good.map((good) => (
                    <li key={good.kind}>
                      <Tick />
                      <span>{goodText(good, format)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {recap.drill && (
              <DrillRow
                drill={recap.drill}
                crossLength={props.crossLength}
                onStart={() => props.onDrill(recap.drill!)}
              />
            )}
            {recap.read === 0 && (
              <section aria-label="With the camera">
                <p>With the camera on, this page also shows which step costs you the most.</p>
              </section>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
