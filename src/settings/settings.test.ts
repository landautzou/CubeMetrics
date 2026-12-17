import { DEFAULTS, OPTION_TABS, SETTINGS_KEY, loadSettings, themeColors } from "./settings";

function storage(saved: Record<string, string>) {
  const store = new Map(Object.entries(saved));
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

describe("settings", () => {
  it("starts from the user's cstimer defaults", () => {
    const s = loadSettings(storage({}));
    expect(s).toEqual(DEFAULTS);
    expect(s).toMatchObject({
      useIns: "n",
      timeU: "c",
      voice: "male",
      timerSize: 20,
      holdTime: "0.3",
      font: "lcd",
      scrSize: 15,
    });
  });

  it("keeps each valid saved value and drops each invalid one on its own", () => {
    const saved = {
      useMilli: true,
      timerSize: 35,
      scrSize: 500,
      voice: "robot",
      cBg: "#123456",
      cFont: "red",
      cTimer: ["#000000"],
      extra: 1,
    };
    const s = loadSettings(storage({ [SETTINGS_KEY]: JSON.stringify(saved) }));
    expect(s.useMilli).toBe(true);
    expect(s.timerSize).toBe(35);
    expect(s.cBg).toBe("#123456");
    expect(s.scrSize).toBe(DEFAULTS.scrSize);
    expect(s.voice).toBe(DEFAULTS.voice);
    expect(s.cFont).toBe(DEFAULTS.cFont);
    expect(s.cTimer).toEqual(DEFAULTS.cTimer);
    expect(s).not.toHaveProperty("extra");
  });

  it("loads the defaults from damaged saved settings", () => {
    expect(loadSettings(storage({ [SETTINGS_KEY]: "{oops" }))).toEqual(DEFAULTS);
    expect(loadSettings(storage({ [SETTINGS_KEY]: "[1,2]" }))).toEqual(DEFAULTS);
  });

  it("carries the old inspection switch into the new setting once, then forgets it", () => {
    const on = storage({ "cubemetrics.inspection": "on" });
    expect(loadSettings(on).useIns).toBe("up");
    expect(on.store.has("cubemetrics.inspection")).toBe(false);
    expect(loadSettings(storage({ "cubemetrics.inspection": "off" })).useIns).toBe("n");
    const both = storage({ "cubemetrics.inspection": "on", [SETTINGS_KEY]: JSON.stringify({ useIns: "down" }) });
    expect(loadSettings(both).useIns).toBe("down");
  });

  it("offers every setting in the OPTION dialog, each default being one of its choices", () => {
    const keys = OPTION_TABS.flatMap((t) => t.rows.map((r) => r.key));
    expect(new Set(keys)).toEqual(new Set(Object.keys(DEFAULTS)));
    expect(OPTION_TABS.map((t) => t.tab)).toEqual(["global", "display", "color", "timer", "scramble", "statistics"]);
  });

  it("takes theme colours from cstimer's palette table", () => {
    expect(themeColors(0)).toEqual({
      cFont: "#000000",
      cBg: "#eeffcc",
      cBoard: "#ffdddd",
      cButton: "#ffbbbb",
      cLink: "#0000ff",
    });
    expect(themeColors(3).cBg).toBe("#000000");
  });
});
