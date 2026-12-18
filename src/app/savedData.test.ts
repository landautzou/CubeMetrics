import { DEFAULTS } from "../settings/settings";
import { loadSettings, saveSettings } from "./savedData";

function memory(saved: Record<string, string> = {}) {
  const store = new Map(Object.entries(saved));
  return {
    store,
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
}

describe("saved data", () => {
  it("round-trips settings", () => {
    const storage = memory();
    saveSettings(storage, { ...DEFAULTS, useMilli: true });
    expect(loadSettings(storage)).toEqual({ ...DEFAULTS, useMilli: true });
  });

  it("keeps the stored format, so existing users' settings still load", () => {
    const storage = memory();
    saveSettings(storage, DEFAULTS);
    expect(JSON.parse(storage.store.get("cubemetrics.settings")!)).toEqual(DEFAULTS);
  });

  it("starts with default settings when nothing is saved", () => {
    expect(loadSettings(memory())).toEqual(DEFAULTS);
  });

  it("loads nothing from damaged saved data", () => {
    const storage = memory({ "cubemetrics.settings": "[1,2]" });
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
    expect(() => saveSettings(refusing, DEFAULTS)).not.toThrow();
    expect(loadSettings(refusing)).toEqual(DEFAULTS);
  });
});
