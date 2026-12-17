import type { CSSProperties } from "react";
import type { Settings } from "../settings/settings";

/** cstimer's auto scramble size: long scrambles shrink, never below a quarter. */
const autoSize = (scramble: string) =>
  Math.max(0.25, Math.round(20 * Math.pow(50 / Math.max(scramble.length, 10), 0.3)) / 20);

const ALIGN = { c: "center", l: "left", r: "right" } as const;

/** The top bar: the ☰ menu button and the scramble, styled by the scramble settings. */
export function Topbar(props: {
  scramble: string | null;
  settings: Settings;
  style: CSSProperties | undefined;
  menuOpen: boolean;
  onMenu: () => void;
}) {
  const { scramble, settings } = props;
  const text = scramble ?? "generating scramble…";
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
          fontFamily: settings.scrMono ? "Monospace" : "Arial",
          textAlign: ALIGN[settings.scrAlign],
          textWrap: settings.scrWrap === "b" ? "balance" : "wrap",
        }}
      >
        <span style={{ fontSize: `${settings.scrASize ? autoSize(text) : 1}em` }}>{text}</span>
      </div>
    </header>
  );
}

/** The ☰ menu: Export and Settings, each an icon and a label. */
export function Menu({ onExport, onSettings }: { onExport: () => void; onSettings: () => void }) {
  return (
    <nav className="cm-menu cm-board" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="cm-menu-item" onClick={onExport}>
        <span className="icon" aria-hidden="true">
          {""}
        </span>{" "}
        Export
      </button>
      <button type="button" className="cm-menu-item" onClick={onSettings}>
        <span className="icon" aria-hidden="true">
          {""}
        </span>{" "}
        Settings
      </button>
    </nav>
  );
}
