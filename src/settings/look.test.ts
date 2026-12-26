import { ACCENTS, contrast, lookOf, readable, type Scene } from "./look";
import { DEFAULTS, OPTION_TABS, settingsFrom } from "./settings";

const PLAIN: Scene = { dark: false, picture: false, live: false };
const look = (patch: Partial<typeof DEFAULTS> = {}, scene: Partial<Scene> = {}) =>
  lookOf({ ...DEFAULTS, ...patch }, { ...PLAIN, ...scene });

describe("the look settings", () => {
  it("start as the site has always looked", () => {
    expect(look()).toMatchObject({ mode: "light", glass: false });
    expect(look().vars).toMatchObject({
      "--font": "#0c1b33",
      "--bg": "#f4f7fb",
      "--board": "#ffffff",
      "--panel": "#ffffff",
      "--dialog": "#ffffff",
      "--link": "#1e5bc6",
      "--line": "#c9d4e3",
      "--round": "0px",
      "--blur": "none",
    });
    expect(look().vars["--text"]).toContain("Schibsted Grotesk");
    expect(look().vars["--digits"]).toMatch(/^digits,/);
  });

  it("keep each valid saved value and drop each invalid one", () => {
    const s = settingsFrom({
      mode: "dark",
      accent: "#ABCDEF",
      dim: 95,
      surface: "wood",
      textFont: "zilla",
      background: "own",
    });
    expect(s).toMatchObject({
      mode: "dark",
      accent: "#ABCDEF",
      dim: 60,
      surface: "flat",
      textFont: "zilla",
      background: "own",
    });
    for (const accent of ["red", "#12345", "#1234567", 7, "#12345g"])
      expect(settingsFrom({ accent }).accent).toBe(DEFAULTS.accent);
  });

  it("are all on the appearance tab", () => {
    const tab = OPTION_TABS.find((t) => t.tab === "appearance")!;
    expect(tab.rows.map((r) => r.key)).toEqual([
      "mode",
      "accent",
      "textFont",
      "timerFont",
      "background",
      "dim",
      "surface",
    ]);
  });
});

describe("lookOf", () => {
  it("is dark when chosen, and follows the computer when asked to", () => {
    expect(look({ mode: "dark" }).mode).toBe("dark");
    expect(look({ mode: "light" }, { dark: true }).mode).toBe("light");
    expect(look({ mode: "system" }, { dark: true }).mode).toBe("dark");
    expect(look({ mode: "system" }).mode).toBe("light");
  });

  it("keeps text readable on both grounds in both modes", () => {
    for (const mode of ["light", "dark"] as const) {
      const { vars } = look({ mode });
      for (const ink of ["--font", "--muted", "--t1", "--t2", "--warn"])
        for (const ground of ["--bg", "--board"])
          expect(contrast(vars[ink]!, vars[ground]!), `${ink} on ${ground}, ${mode}`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["--on-warn"]!, vars["--warn"]!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("shifts any accent until it reads, further over a picture, and leaves one alone that already does", () => {
    for (const mode of ["light", "dark"] as const)
      for (const accent of [...ACCENTS.map((a) => a.colour), "#ffff00", "#000080", "#ffffff", "#000000"])
        for (const picture of [false, true]) {
          const { vars } = look({ mode, accent }, { picture });
          for (const ground of ["--bg", "--board"])
            expect(contrast(vars["--link"]!, vars[ground]!), `${accent} ${mode}`).toBeGreaterThanOrEqual(
              picture ? 7 : 4.5,
            );
        }
    for (const { colour } of ACCENTS) expect(look({ accent: colour }).vars["--link"]).toBe(colour);
    expect(readable("#1e5bc6", ["#ffffff"], 4.5)).toBe("#1e5bc6");
  });

  it("makes Glass round and see-through, but solid and without blur while the camera is read", () => {
    const glass = look({ surface: "glass" });
    expect(glass.glass).toBe(true);
    expect(glass.vars).toMatchObject({ "--panel": "rgb(255 255 255 / 0.6)", "--dialog": "rgb(255 255 255 / 0.82)" });
    expect(glass.vars["--blur"]).toContain("blur(");
    expect(glass.vars["--round"]).not.toBe("0px");
    const live = look({ surface: "glass" }, { live: true });
    expect(live.vars).toMatchObject({ "--blur": "none", "--panel": "rgb(255 255 255 / 0.9)" });
    expect(live.vars["--round"]).toBe(glass.vars["--round"]);
  });

  it("uses the text font for the digits when asked, and the own font only through its own name", () => {
    expect(look({ timerFont: "text", textFont: "zilla" }).vars["--digits"]).toBe(
      look({ textFont: "zilla" }).vars["--text"],
    );
    expect(look({ textFont: "own" }).vars["--text"]).toMatch(/^"CubeMetrics own", "Schibsted Grotesk"/);
  });
});
