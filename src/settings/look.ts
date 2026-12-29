import type { Settings } from "./settings";

export const OWN_FONT = "CubeMetrics own";

export const ACCENTS = [
  { name: "Blue", colour: "#1e5bc6" },
  { name: "Teal", colour: "#0b7285" },
  { name: "Purple", colour: "#6b3fa0" },
  { name: "Pink", colour: "#b3246f" },
  { name: "Orange", colour: "#b4490a" },
  { name: "Graphite", colour: "#475569" },
] as const;

export const TEXT_FONTS: Record<Settings["textFont"], string> = {
  schibsted: '"Schibsted Grotesk", sans-serif',
  hyperlegible: '"Atkinson Hyperlegible", "Schibsted Grotesk", sans-serif',
  zilla: '"Zilla Slab", "Schibsted Grotesk", serif',
  overpass: '"Overpass Mono", "Schibsted Grotesk", monospace',
  own: `"${OWN_FONT}", "Schibsted Grotesk", sans-serif`,
};

const LIGHT = {
  "--font": "#0c1b33",
  "--muted": "#51627e",
  "--bg": "#f4f7fb",
  "--board": "#ffffff",
  "--button": "#eaf0f9",
  "--field": "#eaf0f9",
  "--line": "#c9d4e3",
  "--t1": "#c62828",
  "--t2": "#1b7f3b",
  "--warn": "#c0392b",
  "--on-warn": "#ffffff",
  "--scrim": "rgb(12 27 51 / 0.27)",
};
const DARK: typeof LIGHT = {
  "--font": "#e6edf7",
  "--muted": "#9fb0c8",
  "--bg": "#0d1420",
  "--board": "#151e2e",
  "--button": "#1f2b40",
  "--field": "#1f2b40",
  "--line": "#33435f",
  "--t1": "#ff6b6b",
  "--t2": "#4ccb7a",
  "--warn": "#ff7b6b",
  "--on-warn": "#0d1420",
  "--scrim": "rgb(0 0 0 / 0.55)",
};

const parts = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16));
const hex = (values: number[]) => `#${values.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

function brightness(colour: string): number {
  const [r, g, b] = parts(colour).map((v) => {
    const share = v / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y) as [number, number];
  return (high + 0.05) / (low + 0.05);
}

const STEPS = 25;

export function readable(colour: string, grounds: readonly string[], need: number): string {
  const reads = (c: string) => grounds.every((ground) => contrast(c, ground) >= need);
  const end = brightness(grounds[0]!) > 0.5 ? 0 : 255;
  for (let step = 0; step < STEPS; step++) {
    const shifted = step === 0 ? colour : hex(parts(colour).map((v) => v + ((end - v) * step) / STEPS));
    if (reads(shifted)) return shifted;
  }
  return end === 0 ? "#000000" : "#ffffff";
}

export interface Scene {
  dark: boolean;
  picture: boolean;
}

export interface Look {
  mode: "light" | "dark";
  glass: { backdrop: string; ground: string; board: string; tint: number } | null;
  vars: Record<string, string>;
}

const mixed = (colour: string, into: string, share: number) => {
  const ground = parts(into);
  return hex(parts(colour).map((v, i) => v * share + ground[i]! * (1 - share)));
};

const STICKERS = [0.26, 0.12, 0.19, 0.07, 0.23, 0.14, 0.17, 0.05, 0.21, 0.1, 0.24, 0.15];
const [ACROSS, DOWN, STICKER, GAP] = [9, 8, 250, 26];

function stickersBehind(accent: string, ground: string): string {
  const tiles = Array.from({ length: ACROSS * DOWN }, (_, i) => {
    const [column, row] = [i % ACROSS, Math.floor(i / ACROSS)];
    const colour = mixed(accent, ground, STICKERS[(column * 5 + row * 7) % STICKERS.length]!);
    const at = [column, row].map((n) => n * (STICKER + GAP));
    return `<rect x="${at[0]}" y="${at[1]}" width="${STICKER}" height="${STICKER}" rx="22" fill="${colour}"/>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080"><rect width="1920" height="1080" fill="${ground}"/><g transform="translate(-420 90) rotate(-17)">${tiles.join("")}</g></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const TEXT_CONTRAST = 4.5;
const PICTURE_CONTRAST = 7;
const GLASS_TINT = { light: 0.62, dark: 0.62 };

export function lookOf(settings: Settings, scene: Scene): Look {
  const mode = settings.mode === "system" ? (scene.dark ? "dark" : "light") : settings.mode;
  const palette = mode === "dark" ? DARK : LIGHT;
  const glass = settings.surface === "glass";
  const board = palette["--board"];
  const seeThrough = (share: number) => (glass ? `rgb(${parts(board).join(" ")} / ${share})` : board);
  const need = scene.picture || glass ? PICTURE_CONTRAST : TEXT_CONTRAST;
  const text = TEXT_FONTS[settings.textFont];
  return {
    mode,
    glass: glass
      ? {
          backdrop: stickersBehind(settings.accent, palette["--bg"]),
          ground: palette["--bg"],
          board,
          tint: GLASS_TINT[mode],
        }
      : null,
    vars: {
      ...palette,
      "--link": readable(settings.accent, [palette["--bg"], board], need),
      "--panel": seeThrough(0.9),
      "--dialog": seeThrough(0.95),
      "--frosted": seeThrough(0.72),
      "--round": glass ? "1rem" : "0px",
      "--dim": `${settings.dim}%`,
      "--text": text,
      "--digits": settings.timerFont === "text" ? text : `digits, ${text}`,
      "--digit-width": settings.timerFont === "text" ? "1.25" : "1",
    },
  };
}
