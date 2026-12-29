import { useRef } from "react";
import { ACCENTS, TEXT_FONTS } from "../settings/look";
import type { OptionRow, Settings } from "../settings/settings";

export type OwnKind = "picture" | "font";

export interface OwnFiles {
  has: Record<OwnKind, boolean>;
  onPick: (kind: OwnKind, file: File) => void;
  onRemove: (kind: OwnKind) => void;
}

const OWN_ROWS: Partial<Record<keyof Settings, { kind: OwnKind; label: string; accept: string }>> = {
  background: { kind: "picture", label: "Picture file", accept: "image/*" },
  textFont: { kind: "font", label: "Font file", accept: ".woff2,.woff,.ttf,.otf" },
};

type Row<Kind> = Extract<OptionRow, { kind: Kind }>;

export function Choices({
  row,
  value,
  files,
  disabled,
  onChange,
}: {
  row: Row<"buttons">;
  value: string;
  files: OwnFiles;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const own = OWN_ROWS[row.key];
  const pick = (choice: string) => {
    if (own && choice === "own" && !files.has[own.kind]) input.current?.click();
    else onChange(choice);
  };
  return (
    <>
      <span className="cm-look-label">{row.label}</span>
      <span role="group" aria-label={row.label} className="cm-choices">
        {row.choices.map(([choice, label]) => (
          <button
            key={choice}
            type="button"
            aria-pressed={choice === value}
            disabled={disabled}
            style={row.key === "textFont" ? { fontFamily: TEXT_FONTS[choice as Settings["textFont"]] } : undefined}
            onClick={() => pick(choice)}
          >
            {label}
          </button>
        ))}
      </span>
      {own && (
        <input
          ref={input}
          type="file"
          accept={own.accept}
          aria-label={own.label}
          hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) files.onPick(own.kind, file);
          }}
        />
      )}
      {own && value === "own" && (
        <span className="cm-look-own">
          <button type="button" className="cm-linkbtn" onClick={() => input.current?.click()}>
            Change
          </button>
          <button type="button" className="cm-linkbtn" onClick={() => files.onRemove(own.kind)}>
            Remove
          </button>
        </span>
      )}
    </>
  );
}

export function Accent({
  row,
  value,
  onChange,
}: {
  row: Row<"colour">;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <span className="cm-look-label">{row.label}</span>
      <span role="group" aria-label={row.label} className="cm-accents">
        {ACCENTS.map(({ name, colour }) => (
          <button
            key={colour}
            type="button"
            aria-label={name}
            title={name}
            aria-pressed={colour === value}
            style={{ background: colour }}
            onClick={() => onChange(colour)}
          />
        ))}
        <label>
          Own{" "}
          <input
            type="color"
            aria-label="Your own accent colour"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      </span>
    </>
  );
}

export function Slider({
  row,
  value,
  disabled,
  onChange,
}: {
  row: Row<"slider">;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <label className="cm-slider">
      <span className="cm-look-label">{row.label}</span>
      <input
        type="range"
        min={row.min}
        max={row.max}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span>{value}%</span>
    </label>
  );
}
