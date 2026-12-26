import { DEFAULTS, OPTION_TABS, settingsFrom } from "./settings";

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
      scrSize: 15,
    });
  });

  it("keeps each valid saved value and drops each invalid one on its own", () => {
    const saved = {
      useMilli: true,
      timerSize: 35,
      scrSize: 500,
      voice: "robot",
      extra: 1,
    };
    const s = settingsFrom(saved);
    expect(s.useMilli).toBe(true);
    expect(s.timerSize).toBe(35);
    expect(s.scrSize).toBe(DEFAULTS.scrSize);
    expect(s.voice).toBe(DEFAULTS.voice);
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

  it("plays Better at 5 turns a second unless set to a whole number from 1 to 9", () => {
    expect(DEFAULTS.betterTps).toBe(5);
    expect(settingsFrom({ betterTps: 8 }).betterTps).toBe(8);
    expect(settingsFrom({ betterTps: 12 }).betterTps).toBe(5);
  });

  it("offers every setting but the camera switch and the speed of Better in the OPTION dialog", () => {
    const keys = OPTION_TABS.flatMap((t) => t.rows.map((r) => r.key));
    expect(new Set([...keys, "camera", "betterTps"])).toEqual(new Set(Object.keys(DEFAULTS)));
    expect(keys).not.toContain("camera");
    expect(OPTION_TABS.map((t) => t.tab)).toEqual([
      "global",
      "appearance",
      "display",
      "timer",
      "scramble",
      "statistics",
      "video",
    ]);
  });

  it("caps saved video at 5 GB unless set to a whole number of GB from 1 to 10,000", () => {
    expect(DEFAULTS.videoCapGb).toBe(5);
    expect(settingsFrom({ videoCapGb: 10 }).videoCapGb).toBe(10);
    expect(settingsFrom({ videoCapGb: 0 }).videoCapGb).toBe(5);
    expect(settingsFrom({ videoCapGb: 2.5 }).videoCapGb).toBe(5);
  });

  it("drops the cstimer colours, theme and timer font a saved settings object still holds", () => {
    const s = settingsFrom({
      theme: "3",
      cBg: "#123456",
      cFont: "#000000",
      cTimer: ["#ff0000"],
      font: "lcd3",
      cPb: "#ff4400",
    });
    for (const key of ["theme", "cBg", "cFont", "cTimer", "font", "cPb"]) expect(s).not.toHaveProperty(key);
  });
});
