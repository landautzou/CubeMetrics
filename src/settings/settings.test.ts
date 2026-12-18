import { DEFAULTS, OPTION_TABS, settingsFrom, themeColors } from "./settings";

describe("settings", () => {
  it("starts from the user's cstimer defaults", () => {
    const s = settingsFrom(undefined);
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
    const s = settingsFrom(saved);
    expect(s.useMilli).toBe(true);
    expect(s.timerSize).toBe(35);
    expect(s.cBg).toBe("#123456");
    expect(s.scrSize).toBe(DEFAULTS.scrSize);
    expect(s.voice).toBe(DEFAULTS.voice);
    expect(s.cFont).toBe(DEFAULTS.cFont);
    expect(s.cTimer).toEqual(DEFAULTS.cTimer);
    expect(s).not.toHaveProperty("extra");
  });

  it("turns the camera on by default, and keeps a saved true or false but nothing else", () => {
    expect(DEFAULTS.camera).toBe(true);
    expect(settingsFrom({ camera: false }).camera).toBe(false);
    expect(settingsFrom({ camera: "off" }).camera).toBe(true);
    expect(settingsFrom({ camera: 0 }).camera).toBe(true);
  });

  it("gives the defaults for anything that is not a settings object", () => {
    expect(settingsFrom(null)).toEqual(DEFAULTS);
    expect(settingsFrom([1, 2])).toEqual(DEFAULTS);
    expect(settingsFrom("useMilli")).toEqual(DEFAULTS);
  });

  it("offers every setting but the camera switch in the OPTION dialog", () => {
    const keys = OPTION_TABS.flatMap((t) => t.rows.map((r) => r.key));
    expect(new Set([...keys, "camera"])).toEqual(new Set(Object.keys(DEFAULTS)));
    expect(keys).not.toContain("camera");
    expect(OPTION_TABS.map((t) => t.tab)).toEqual([
      "global",
      "display",
      "color",
      "timer",
      "scramble",
      "statistics",
      "video",
    ]);
  });

  it("caps saved video at 10 GB unless set to a whole number of GB from 1 to 10,000", () => {
    expect(DEFAULTS.videoCapGb).toBe(10);
    expect(settingsFrom({ videoCapGb: 250 }).videoCapGb).toBe(250);
    expect(settingsFrom({ videoCapGb: 0 }).videoCapGb).toBe(10);
    expect(settingsFrom({ videoCapGb: 2.5 }).videoCapGb).toBe(10);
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
