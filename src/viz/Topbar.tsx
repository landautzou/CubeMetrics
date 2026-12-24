import type { CSSProperties } from "react";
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
      </div>
    </header>
  );
}

export function Menu({
  cameraOn,
  onCamera,
  onUpload,
  onGuide,
  onAnalysis,
  onHands,
  onImport,
  onExport,
  onSettings,
}: {
  cameraOn: boolean;
  onCamera: () => void;
  onUpload: () => void;
  onGuide: () => void;
  onAnalysis: () => void;
  onHands: (() => void) | null;
  onImport: () => void;
  onExport: () => void;
  onSettings: () => void;
}) {
  return (
    <nav className="cm-menu cm-board" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="cm-menu-item" onClick={onCamera}>
        <span className="icon" aria-hidden="true">
          {"\ue90f"}
        </span>{" "}
        {cameraOn ? "Camera off" : "Camera on"}
      </button>
      <button type="button" className="cm-menu-item" onClick={onUpload}>
        <span className="icon" aria-hidden="true">
          {"\ue913"}
        </span>{" "}
        Upload video
      </button>
      <button type="button" className="cm-menu-item" onClick={onGuide}>
        <span className="icon" aria-hidden="true">
          {"\ue90f"}
        </span>{" "}
        Set up camera
      </button>
      <button type="button" className="cm-menu-item" onClick={onAnalysis}>
        <span className="icon" aria-hidden="true">
          {"\ue90f"}
        </span>{" "}
        Solve analysis
      </button>
      {onHands && (
        <button type="button" className="cm-menu-item" onClick={onHands}>
          <span className="icon" aria-hidden="true">
            {"\ue90f"}
          </span>{" "}
          Hands-free setup
        </button>
      )}
      <button type="button" className="cm-menu-item" onClick={onImport}>
        <svg className="icon" viewBox="0 0 32 32" width="1em" height="1em" fill="currentColor" aria-hidden="true">
          <path d="M13 3h6v9h6l-9 10-9-10h6zM5 20h3l8 8.5 8-8.5h3l4 7v3H1v-3z" />
        </svg>{" "}
        Import
      </button>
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
