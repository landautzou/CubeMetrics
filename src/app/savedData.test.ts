import { DEFAULTS } from "../settings/settings";
import type { Solve } from "../stats/stats";
import { loadSettings, loadSolves, saveSettings, saveSolves } from "./savedData";

function memory(saved: Record<string, string> = {}) {
  const store = new Map(Object.entries(saved));
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

const solve: Solve = { ms: 12_340, penalty: "+2", scramble: "R U", date: 1_797_484_800, comment: "PLL skip" };

describe("saved data", () => {
  it("round-trips solves and settings", () => {
    const storage = memory();
    saveSolves(storage, [solve]);
    saveSettings(storage, { ...DEFAULTS, useMilli: true });
    expect(loadSolves(storage)).toEqual([solve]);
    expect(loadSettings(storage)).toEqual({ ...DEFAULTS, useMilli: true });
  });

  it("keeps the stored format, so existing users' solves and settings still load", () => {
    const storage = memory();
    saveSolves(storage, [solve]);
    saveSettings(storage, DEFAULTS);
    expect(storage.store.get("cubemetrics.solves")).toBe(
      '[{"ms":12340,"penalty":"+2","scramble":"R U","date":1797484800,"comment":"PLL skip"}]',
    );
    expect(JSON.parse(storage.store.get("cubemetrics.settings")!)).toEqual(DEFAULTS);
  });

  it("starts empty, with default settings, when nothing is saved", () => {
    expect(loadSolves(memory())).toEqual([]);
    expect(loadSettings(memory())).toEqual(DEFAULTS);
  });

  it("drops each invalid saved solve and keeps the rest", () => {
    const saved = JSON.stringify([solve, { ms: "x" }, null, { ...solve, penalty: "??" }, { ...solve, ms: Infinity }]);
    expect(loadSolves(memory({ "cubemetrics.solves": saved }))).toEqual([solve]);
  });

  it("loads nothing from damaged saved data", () => {
    const storage = memory({ "cubemetrics.solves": "{oops", "cubemetrics.settings": "[1,2]" });
    expect(loadSolves(storage)).toEqual([]);
    expect(loadSettings(storage)).toEqual(DEFAULTS);
    expect(loadSettings(memory({ "cubemetrics.settings": "{oops" }))).toEqual(DEFAULTS);
  });

  it("carries the old inspection switch into the new setting once, then forgets it", () => {
    const on = memory({ "cubemetrics.inspection": "on" });
    expect(loadSettings(on).useIns).toBe("up");
    expect(on.store.has("cubemetrics.inspection")).toBe(false);
    expect(loadSettings(memory({ "cubemetrics.inspection": "off" })).useIns).toBe("n");
    const both = memory({
      "cubemetrics.inspection": "on",
      "cubemetrics.settings": JSON.stringify({ useIns: "down" }),
    });
    expect(loadSettings(both).useIns).toBe("down");
  });

  it("still carries the old inspection switch over when storage refuses to forget it", () => {
    const stuck = {
      ...memory({ "cubemetrics.inspection": "on" }),
      removeItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };
    expect(loadSettings(stuck).useIns).toBe("up");
  });

  it("does not throw when storage refuses to read or write", () => {
    const refusing = {
      getItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
      removeItem: () => {
        throw new DOMException("blocked", "SecurityError");
      },
    };
    expect(() => saveSolves(refusing, [solve])).not.toThrow();
    expect(() => saveSettings(refusing, DEFAULTS)).not.toThrow();
    expect(loadSolves(refusing)).toEqual([]);
    expect(loadSettings(refusing)).toEqual(DEFAULTS);
  });
});
