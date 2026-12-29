import { useLayoutEffect, useRef, type CSSProperties } from "react";
import type { Settings } from "../settings/settings";
import type { ScrambleNoteState } from "./ScrambleNote";

const autoSize = (scramble: string) =>
  Math.max(0.25, Math.round(20 * Math.pow(50 / Math.max(scramble.length, 10), 0.3)) / 20);

export interface Arrows {
  previous: (() => void) | null;
  next: (() => void) | null;
}

function Arrow({ label, d, onClick }: { label: string; d: string; onClick: (() => void) | null }) {
  return (
    <button type="button" className="cm-arrow" aria-label={label} disabled={!onClick} onClick={() => onClick?.()}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={d} />
      </svg>
    </button>
  );
}

function useFit(text: string, settings: Settings) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const fit = () => {
      const box = ref.current;
      if (!box) return;
      box.style.width = "";
      const lines = [...box.firstElementChild!.getClientRects()];
      if (lines.length < 2) return;
      const left = Math.min(...lines.map((line) => line.left));
      const right = Math.max(...lines.map((line) => line.right));
      box.style.width = `${Math.ceil(right - left) + 2}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      window.removeEventListener("resize", fit);
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  }, [text, settings]);
  return ref;
}

const ALIGN = { c: "center", l: "left", r: "right" } as const;

export function Topbar(props: {
  scramble: string | null;
  settings: Settings;
  note: ScrambleNoteState | null;
  style: CSSProperties | undefined;
  menuOpen: boolean;
  onMenu: () => void;
  arrows: Arrows | null;
}) {
  const { scramble, settings, note, arrows } = props;
  const text = scramble ?? "generating scramble…";
  const moves = text.split(" ");
  const fit = useFit(text, settings);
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
      <div className="cm-scramble-bar">
        {arrows && <Arrow label="Previous scramble" d="M15 5l-7 7 7 7" onClick={arrows.previous} />}
        <div
          ref={fit}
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
        </div>
        {arrows && <Arrow label="Next scramble" d="M9 5l7 7-7 7" onClick={arrows.next} />}
      </div>
    </header>
  );
}
