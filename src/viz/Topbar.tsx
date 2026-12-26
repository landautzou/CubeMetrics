import type { CSSProperties, ReactNode } from "react";
import type { Settings } from "../settings/settings";
import type { ScrambleNoteState } from "./ScrambleNote";

const autoSize = (scramble: string) =>
  Math.max(0.25, Math.round(20 * Math.pow(50 / Math.max(scramble.length, 10), 0.3)) / 20);

const ALIGN = { c: "center", l: "left", r: "right" } as const;

export function Topbar(props: {
  scramble: string | null;
  settings: Settings;
  note: ScrambleNoteState | null;
  style: CSSProperties | undefined;
  menuOpen: boolean;
  onMenu: () => void;
  hint?: string;
  action?: ReactNode;
}) {
  const { scramble, settings, note } = props;
  const text = scramble ?? "generating scramble…";
  const moves = text.split(" ");
  const slip = note?.kind === "wrong" && scramble !== null ? note.slip.number - 1 : moves.length;
  return (
    <header className="cm-top cm-board" style={props.style}>
      <button
        type="button"
        className="cm-burger"
        aria-label="Menu"
        aria-expanded={props.menuOpen}
        onClick={(e) => {
          e.stopPropagation();
          props.onMenu();
        }}
      >
        <span />
        <span />
        <span />
      </button>
      <div
        className="cm-scramble"
        data-testid="scramble"
        style={{
          fontSize: `${settings.scrSize / 7}em`,
          textAlign: ALIGN[settings.scrAlign],
          textWrap: settings.scrWrap === "b" ? "balance" : "wrap",
        }}
      >
        <span style={{ fontSize: `${settings.scrASize ? autoSize(text) : 1}em` }}>
          {slip < moves.length ? (
            <>
              {moves.slice(0, slip).map((move) => `${move} `)}
              <mark className="cm-slip">{moves[slip]}</mark>
              {moves.slice(slip + 1).map((move) => ` ${move}`)}
            </>
          ) : (
            text
          )}
        </span>
        {props.hint && <div className="cm-scramble-hint">{props.hint}</div>}
      </div>
      {props.action}
    </header>
  );
}
