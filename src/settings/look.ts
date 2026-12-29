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

const GLASS: typeof LIGHT = {
  "--font": "#ffffff",
  "--muted": "#dbe4ea",
  "--bg": "#10191d",
  "--board": "#1c272c",
  "--button": "rgb(255 255 255 / 0.14)",
  "--field": "rgb(255 255 255 / 0.16)",
  "--line": "rgb(255 255 255 / 0.28)",
  "--t1": "#ff6b6b",
  "--t2": "#4ccb7a",
  "--warn": "#ff7b6b",
  "--on-warn": "#0d1420",
  "--scrim": "rgb(4 10 14 / 0.4)",
};
export const BEHIND_GLASS = "#5c5c5c";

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
  glass: { frost: number; bend: number } | null;
  vars: Record<string, string>;
}

const NOT_ON_GLASS: readonly (keyof Settings)[] = ["mode", "dim"];
const ONLY_ON_GLASS: readonly (keyof Settings)[] = ["frost", "bend"];

export function hasEffect(key: keyof Settings, { surface, background }: Settings): boolean {
  if (surface === "glass") return !NOT_ON_GLASS.includes(key);
  return !ONLY_ON_GLASS.includes(key) && !(key === "dim" && background === "none");
}

const TEXT_CONTRAST = 4.5;
const PICTURE_CONTRAST = 7;

export function lookOf(settings: Settings, scene: Scene): Look {
  const glass = settings.surface === "glass";
  const chosen = settings.mode === "system" ? (scene.dark ? "dark" : "light") : settings.mode;
  const mode = glass ? "dark" : chosen;
  const palette = glass ? GLASS : mode === "dark" ? DARK : LIGHT;
  const grounds = glass ? [BEHIND_GLASS] : [palette["--bg"], palette["--board"]];
  const need = scene.picture && !glass ? PICTURE_CONTRAST : TEXT_CONTRAST;
  const text = TEXT_FONTS[settings.textFont];
  const inks = ["--t1", "--t2", "--warn"] as const;
  return {
    mode,
    glass: glass ? { frost: settings.frost, bend: settings.bend } : null,
    vars: {
      ...palette,
      ...(glass ? Object.fromEntries(inks.map((ink) => [ink, readable(palette[ink], grounds, TEXT_CONTRAST)])) : {}),
      "--link": readable(settings.accent, grounds, need),
      "--raised": glass ? palette["--button"] : palette["--board"],
      "--round": glass ? "1.6rem" : "0px",
      "--dim": `${settings.dim}%`,
      "--text": text,
      "--digits": settings.timerFont === "text" ? text : `digits, ${text}`,
      "--digit-width": settings.timerFont === "text" ? "1.25" : "1",
    },
  };
}
