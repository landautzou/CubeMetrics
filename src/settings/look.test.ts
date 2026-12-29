import { ACCENTS, BEHIND_GLASS, contrast, hasEffect, lookOf, readable, type Scene } from "./look";
import { DEFAULTS, OPTION_TABS, settingsFrom } from "./settings";

const PLAIN: Scene = { dark: false, picture: false };
const look = (patch: Partial<typeof DEFAULTS> = {}, scene: Partial<Scene> = {}) =>
  lookOf({ ...DEFAULTS, ...patch }, { ...PLAIN, ...scene });

describe("the look settings", () => {
  it("start as the site has always looked", () => {
    expect(look()).toMatchObject({ mode: "light", glass: null });
    expect(look().vars).toMatchObject({
      "--font": "#0c1b33",
      "--bg": "#f4f7fb",
      "--board": "#ffffff",
      "--raised": "#ffffff",
      "--link": "#1e5bc6",
      "--line": "#c9d4e3",
      "--round": "0px",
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
    for (const background of ["island", "sunset", "mist"])
      expect(settingsFrom({ background }).background).toBe(background);
    expect(settingsFrom({ background: "beach" }).background).toBe("none");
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
      "frost",
      "bend",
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

  it("makes Glass round, with white text and every other colour readable over the brightest it lets through", () => {
    for (const { colour } of ACCENTS) {
      const { mode, glass, vars } = look({ surface: "glass", accent: colour, frost: 40, bend: 20 }, { picture: true });
      expect({ mode, glass }).toEqual({ mode: "dark", glass: { frost: 40, bend: 20 } });
      expect(vars).toMatchObject({ "--font": "#ffffff" });
      expect(vars["--round"]).not.toBe("0px");
      for (const ink of ["--font", "--muted", "--link", "--t1", "--t2", "--warn"])
        expect(contrast(vars[ink]!, BEHIND_GLASS), `${ink} on Glass`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(vars["--on-warn"]!, vars["--warn"]!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("knows which settings do nothing in the chosen style", () => {
    const without = (patch: Partial<typeof DEFAULTS>) =>
      OPTION_TABS.find((t) => t.tab === "appearance")!
        .rows.map((row) => row.key)
        .filter((key) => !hasEffect(key, { ...DEFAULTS, ...patch }));
    expect(without({})).toEqual(["dim", "frost", "bend"]);
    expect(without({ background: "sunset" })).toEqual(["frost", "bend"]);
    expect(without({ surface: "glass", background: "own" })).toEqual(["mode", "dim"]);
  });

  it("uses the text font for the digits when asked, and the own font only through its own name", () => {
    expect(look({ timerFont: "text", textFont: "zilla" }).vars["--digits"]).toBe(
      look({ textFont: "zilla" }).vars["--text"],
    );
    expect(look({ textFont: "own" }).vars["--text"]).toMatch(/^"CubeMetrics own", "Schibsted Grotesk"/);
  });
});
