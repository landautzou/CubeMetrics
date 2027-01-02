import { analysisFor, openLibrary } from "./library";
import { ANALYSIS_KEY, SOLVES_KEY, localSolveStore } from "./localSolves";
import { memorySolveStore } from "./memorySolveStore";
import { parseAnalysis, type AnalysisRecord, type SavedSolve, type SolveStore, type Store } from "./solveStore";

function local(saved: Record<string, string> = {}) {
  const map = new Map(Object.entries(saved));
  const storage: Store = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
  return storage;
}

const solve = (id: number): SavedSolve => ({ id, ms: 9_000, penalty: "+2", scramble: "R U", date: 1_797_484_800 });

const full = (id: number, ms = 9_000): AnalysisRecord => ({
  id,
  solveStart: 1_000,
  inspectionStart: 0,
  ms,
  penalty: "+2",
  videoStart: -400,
  outcome: "full",
  colour: "D",
  hold: ["x2"],
  reason: null,
  read: { seconds: 9.5, frames: 570, read: 565, seen: 560, longestGapMs: 33 },
  moves: Array.from({ length: 70 }, (_, i) => ({ move: ["R", "U", "R'", "U'"][i % 4]!, at: 100 + i * 120 })),
  steps: [
    { name: "cross", start: 0, first: 300, end: 1_500, case: null, whole: null },
    { name: "pair 1", start: 1_500, first: 1_900, end: 2_600, case: "F2L 12", whole: null },
    { name: "oll", start: 6_000, first: 6_400, end: 7_000, case: "EO line", whole: "OLL 27" },
    { name: "corners", start: 7_000, first: 7_300, end: 7_800, case: "OCLL 26", whole: null },
    { name: "pll", start: 7_800, first: 8_100, end: 9_000, case: "PLL T", whole: null },
  ],
});

const oldShape = (id: number) => ({
  id,
  solveStart: 1_000,
  inspectionStart: null,
  ms: 9_000,
  penalty: "OK",
  phases: [],
  moves: [],
});

const stores: [string, () => { store: SolveStore; restart: () => SolveStore }][] = [
  [
    "memory",
    () => {
      const store = memorySolveStore();
      return { store, restart: () => store };
    },
  ],
  [
    "local storage",
    () => {
      const storage = local();
      const open = () => localSolveStore(storage, memorySolveStore(), "no video");
      return { store: open(), restart: open };
    },
  ],
];

describe.each(stores)("solves in the %s store", (_, make) => {
  it("changes several solves at once and leaves the others alone", async () => {
    const { store, restart } = make();
    const all = [1, 2, 3].map((id) => ({ solve: solve(id), analysis: full(id) }));
    await store.addAll(all);
    await store.updateAll([1, 3].map((id) => ({ ...solve(id), session: "Slow" })));
    expect((await restart().load()).map(({ session }) => session)).toEqual(["Slow", undefined, "Slow"]);
    expect(await restart().loadAnalysis(3)).toEqual(full(3));
  });
});

describe.each(stores)("analysis records in the %s store", (_, make) => {
  it("keeps a full analysis saved after its solve, unchanged across a restart", async () => {
    const { store, restart } = make();
    await store.add(solve(1), analysisFor(solve(1), 10_000, null));
    await store.saveAnalysis(full(1));
    expect(await store.loadAnalysis(1)).toEqual(full(1));
    const restarted = restart();
    expect(await restarted.loadAnalysis(1)).toEqual(full(1));
    expect(await restarted.analyses()).toEqual([full(1)]);
  });

  it("returns every analysis in solve order", async () => {
    const { store } = make();
    await store.add(solve(2), full(2));
    await store.add(solve(1), analysisFor(solve(1), 10_000, null));
    await store.saveAnalysis(full(1));
    expect((await store.analyses()).map((a) => a.id)).toEqual([1, 2]);
  });

  it("keeps one record, the later one, when an analysis is saved twice", async () => {
    const { store, restart } = make();
    await store.add(solve(1), analysisFor(solve(1), 10_000, null));
    await store.saveAnalysis(full(1, 8_000));
    await store.saveAnalysis(full(1, 9_000));
    expect(await restart().analyses()).toEqual([full(1, 9_000)]);
  });

  it("removes a solve's analysis with the solve", async () => {
    const { store, restart } = make();
    await store.add(solve(1), analysisFor(solve(1), 10_000, null));
    await store.add(solve(2), full(2));
    await store.saveAnalysis(full(1));
    await store.remove(1);
    expect(await restart().analyses()).toEqual([full(2)]);
    expect(await restart().loadAnalysis(1)).toBeNull();
  });

  it("saves nothing for a solve that was removed before its analysis was ready", async () => {
    const { store, restart } = make();
    await store.add(solve(1), analysisFor(solve(1), 10_000, null));
    await store.remove(1);
    await store.saveAnalysis(full(1));
    expect(await restart().analyses()).toEqual([]);
  });
});

describe("analysis records written before steps existed", () => {
  const upgraded = {
    id: 1,
    solveStart: 1_000,
    inspectionStart: null,
    ms: 9_000,
    penalty: "OK",
    videoStart: null,
    outcome: "none",
    colour: null,
    hold: [],
    reason: null,
    read: null,
    moves: [],
    steps: [],
  };

  it("load from local storage with no steps", async () => {
    const storage = local({
      [SOLVES_KEY]: JSON.stringify([solve(1)]),
      [ANALYSIS_KEY]: JSON.stringify([oldShape(1)]),
    });
    const store = localSolveStore(storage, memorySolveStore(), "no video");
    expect(await store.loadAnalysis(1)).toEqual(upgraded);
    expect(await store.analyses()).toEqual([upgraded]);
  });

  it("move out of local storage into the store with no steps", async () => {
    const storage = local({
      [SOLVES_KEY]: JSON.stringify([solve(1)]),
      [ANALYSIS_KEY]: JSON.stringify([oldShape(1)]),
    });
    const store = memorySolveStore();
    await openLibrary(store, storage);
    expect(await store.analyses()).toEqual([upgraded]);
  });
});

describe("reading a stored analysis", () => {
  it("reads a full record as it was written", () => {
    expect(parseAnalysis(JSON.parse(JSON.stringify(full(3))))).toEqual(full(3));
  });

  it("keeps where the cube really started, and refuses a start that is not moves", () => {
    const off = { ...full(3), start: "R U2 F'" };
    expect(parseAnalysis(JSON.parse(JSON.stringify(off)))).toEqual(off);
    expect(parseAnalysis({ ...off, start: "R Q" })).toBeNull();
    expect(parseAnalysis({ ...off, start: 4 })).toBeNull();
  });

  it("keeps what the camera saw at the stop, and refuses an ending it does not know", () => {
    const short = { ...full(3), ending: "+2" as const };
    expect(parseAnalysis(JSON.parse(JSON.stringify(short)))).toEqual(short);
    expect(parseAnalysis(full(3))).not.toHaveProperty("ending");
    expect(parseAnalysis({ ...full(3), ending: "+4" })).toBeNull();
  });

  it("keeps the stretches the camera did not see, and refuses ones without times", () => {
    const covered = { ...full(3), gaps: [{ from: 7300, to: 8500 }] };
    expect(parseAnalysis(JSON.parse(JSON.stringify(covered)))).toEqual(covered);
    expect(parseAnalysis({ ...covered, gaps: [{ from: 7300 }] })).toBeNull();
    expect(parseAnalysis({ ...covered, gaps: "7300" })).toBeNull();
  });

  it("reads a failed record with why it failed and what the camera gave", () => {
    const failed = { ...full(3), outcome: "failed" as const, reason: "The cube was not seen.", moves: [], steps: [] };
    expect(parseAnalysis(JSON.parse(JSON.stringify(failed)))).toEqual(failed);
  });

  it("reads a failed record saved before frames read were counted as if every frame was read", () => {
    const failed = { ...full(3), outcome: "failed" as const, reason: "The cube was not seen.", moves: [], steps: [] };
    const { read: _read, ...older } = failed.read!;
    expect(parseAnalysis(JSON.parse(JSON.stringify({ ...failed, read: older })))?.read).toEqual({
      ...older,
      read: older.frames,
    });
  });

  it("refuses records that are not analyses", () => {
    const record = full(3);
    const step = record.steps[0]!;
    for (const bad of [
      null,
      "x",
      { ...record, id: 0 },
      { ...record, ms: "9" },
      { ...record, penalty: "+3" },
      { ...record, outcome: "maybe" },
      { ...record, colour: "W" },
      { ...record, videoStart: "0" },
      { ...record, moves: [{ move: 1, at: 0 }] },
      { ...record, steps: [{ ...step, name: "f2l" }] },
      { ...record, steps: [{ ...step, case: 7 }] },
      { ...record, steps: "none" },
      { ...record, hold: "x2" },
      { ...record, hold: ["R"] },
      { ...record, reason: 7 },
      { ...record, read: { ...record.read, frames: "570" } },
      { ...record, read: 3 },
    ])
      expect(parseAnalysis(bad)).toBeNull();
  });
});
