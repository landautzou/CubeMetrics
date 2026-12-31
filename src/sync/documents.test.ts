import { DEFAULTS, type Settings } from "../settings/settings";
import {
  bothKept,
  keptFrom,
  settingsFromAccount,
  sharedSettings,
  syncDocument,
  type Kept,
  type LocalDocument,
  type SharedSettings,
} from "./documents";
import { newJournal } from "./journal";

function account() {
  const saved: { name: string; data: unknown }[] = [];
  let saves = 0;
  return {
    saved,
    saves: () => saves,
    server: {
      documents: async () => saved,
      saveDocument: async (name: string, data: unknown) => {
        saves++;
        const at = saved.findIndex((one) => one.name === name);
        saved.splice(at === -1 ? saved.length : at, 1, { name, data: JSON.parse(JSON.stringify(data)) });
      },
    },
  };
}

function settingsOn(server: ReturnType<typeof account>, start: Partial<Settings> = {}) {
  let settings: Settings = { ...DEFAULTS, ...start };
  let journal = newJournal("me", "d");
  const document: LocalDocument<SharedSettings> = {
    name: "settings",
    mine: () => sharedSettings(settings),
    read: settingsFromAccount,
    both: null,
    take: (theirs) => (settings = { ...settings, ...theirs }),
  };
  return {
    now: () => settings,
    set: (change: Partial<Settings>) => (settings = { ...settings, ...change }),
    sync: async () => (journal = await syncDocument(server.server, document, server.saved, journal)),
  };
}

describe("syncing settings", () => {
  it("gives a new computer the account's settings, then follows whichever computer changed last", async () => {
    const server = account();
    const a = settingsOn(server, { mode: "dark", holdTime: "0.55" });
    const b = settingsOn(server);
    await a.sync();
    await b.sync();
    expect(b.now()).toMatchObject({ mode: "dark", holdTime: "0.55" });
    b.set({ mode: "light" });
    await b.sync();
    await a.sync();
    expect(a.now().mode).toBe("light");
  });

  it("leaves out what belongs to one computer, and comes to rest", async () => {
    const server = account();
    const a = settingsOn(server, { camera: false, textFont: "own", background: "own" });
    const b = settingsOn(server, { camera: true, textFont: "zilla" });
    for (const one of [a, b, a, b]) await one.sync();
    expect(b.now()).toMatchObject({ camera: true, textFont: "zilla", background: "none" });
    expect(a.now()).toMatchObject({ camera: false, textFont: "own", background: "own" });
    expect(server.saves()).toBe(1);
  });

  it("does not undo a setting that a newer version of the app added", async () => {
    const server = account();
    const a = settingsOn(server);
    server.saved.push({ name: "settings", data: { ...sharedSettings(DEFAULTS), mode: "dark", fromTheFuture: 1 } });
    await a.sync();
    await a.sync();
    expect(a.now().mode).toBe("dark");
    expect(server.saves()).toBe(0);
    expect(server.saved[0]!.data).toHaveProperty("fromTheFuture", 1);
  });
});

describe("syncing practice", () => {
  it("joins the marks and practice times of two computers that both changed", async () => {
    const server = account();
    const on = (kept: Kept) => {
      let mine = kept;
      let journal = newJournal("me", "d");
      const document: LocalDocument<Kept> = {
        name: "training",
        mine: () => mine,
        read: keptFrom,
        both: bothKept,
        take: (theirs) => (mine = theirs),
      };
      return {
        now: () => mine,
        sync: async () => (journal = await syncDocument(server.server, document, server.saved, journal)),
      };
    };
    const one = { key: "PLL T", ms: 900 };
    const a = on(keptFrom({ marks: { "PLL T": "known" }, tries: [{ ...one, at: 1 }] }));
    const b = on(keptFrom({ marks: { "PLL Y": "learning" }, tries: [{ ...one, at: 2 }] }));
    for (const computer of [a, b, a, b]) await computer.sync();
    expect(a.now().marks).toEqual({ "PLL T": "known", "PLL Y": "learning" });
    expect(a.now().tries.map(({ at }) => at)).toEqual([1, 2]);
    expect(b.now()).toEqual(a.now());
    expect(server.saves()).toBe(2);
  });
});
