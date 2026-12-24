import type { Solve } from "../stats/stats";
import { memorySolveStore } from "./memorySolveStore";
import {
  analysisFor,
  checkVideoSave,
  formatBytes,
  inOrder,
  checkPersistence,
  keepReadings,
  loadReadings,
  openLibrary,
  removeSolve,
  removeVideo,
  saveVideo,
} from "./library";
import type { SavedSolve, Store } from "./solveStore";

const OLD_KEY = "cubemetrics.solves";
const GB = 1_000_000_000;

function local(saved: Record<string, string> = {}) {
  const map = new Map(Object.entries(saved));
  const storage: Store = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
  return { map, storage };
}

const oldSolve = (ms: number, i: number): Solve => ({
  ms,
  penalty: "OK",
  scramble: `S${i + 1}`,
  date: 1_797_484_800 + i * 60,
});
const oldSolves = (...ms: number[]) => JSON.stringify(ms.map(oldSolve));

const saved = (id: number, ms = 10_000): SavedSolve => ({ ...oldSolve(ms, id - 1), id });
const bytes = (n: number) => new Blob([new Uint8Array(n)], { type: "video/webm" });

describe("moving old solves out of local storage", () => {
  it("moves every old solve into the store with its analysis, then removes the old copy", async () => {
    const { map, storage } = local({ [OLD_KEY]: oldSolves(12_000, 9_000, 11_500) });
    const store = memorySolveStore();
    const opened = await openLibrary(store, storage);
    expect(opened.notices).toEqual([]);
    expect(opened.solves.map((s) => [s.id, s.ms, s.scramble])).toEqual([
      [1, 12_000, "S1"],
      [2, 9_000, "S2"],
      [3, 11_500, "S3"],
    ]);
    expect(map.has(OLD_KEY)).toBe(false);
    const restarted = await openLibrary(store, storage);
    expect(restarted.solves).toEqual(opened.solves);
    expect(await store.loadAnalysis(2)).toEqual({
      id: 2,
      solveStart: (1_797_484_800 + 60) * 1000 - 9_000,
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
    });
  });

  it("keeps the old solves, and keeps using them, when a write fails partway", async () => {
    const old = oldSolves(12_000, 9_000, 11_500);
    const { map, storage } = local({ [OLD_KEY]: old });
    const store = memorySolveStore({ failAfterAdds: 2 });
    const opened = await openLibrary(store, storage);
    expect(map.get(OLD_KEY)).toBe(old);
    expect(opened.solves.map((s) => s.ms)).toEqual([12_000, 9_000, 11_500]);
    expect(opened.notices).toEqual([
      "Your times could not be moved to the new store, so they stay in local storage for now. Nothing was lost. Video can't be saved until they move; reload to try again.",
    ]);
    expect(opened.store.videoProblem).not.toBeNull();
    expect(await store.load()).toEqual([]);
  });

  it("does not leave half a move behind: a later try starts again from the old solves", async () => {
    const { map, storage } = local({ [OLD_KEY]: oldSolves(12_000, 9_000, 11_500) });
    const store = memorySolveStore({ failAfterAdds: 2 });
    await openLibrary(store, storage);
    store.failAfterAdds(null);
    const opened = await openLibrary(store, storage);
    expect(opened.notices).toEqual([]);
    expect(opened.solves.map((s) => s.ms)).toEqual([12_000, 9_000, 11_500]);
    expect(map.has(OLD_KEY)).toBe(false);
  });

  it("moves the old solves once, then adds times kept in local storage while the database was down after them", async () => {
    const { map, storage } = local({ [OLD_KEY]: oldSolves(12_000) });
    const store = memorySolveStore();
    await openLibrary(store, storage);
    const down = await openLibrary(memorySolveStore({ broken: true }), storage);
    expect(down.solves).toEqual([]);
    await down.store.add(saved(1, 8_000), analysisFor(saved(1, 8_000), 50_000, 2_000));
    const opened = await openLibrary(store, storage);
    expect(opened.solves.map((s) => [s.id, s.ms])).toEqual([
      [1, 12_000],
      [2, 8_000],
    ]);
    expect(await store.loadAnalysis(2)).toMatchObject({ id: 2, ms: 8_000, inspectionStart: 50_000 - 8_000 - 2_000 });
    expect(map.has(OLD_KEY)).toBe(false);
    expect((await openLibrary(store, storage)).solves).toHaveLength(2);
  });

  it("skips old entries that are not solves, as before", async () => {
    const good = { ms: 9_000, penalty: "OK", scramble: "R", date: 1, comment: "nice" };
    const { storage } = local({
      [OLD_KEY]: JSON.stringify([good, { ms: "x" }, null, { ...good, penalty: "??" }, { ...good, ms: Infinity }]),
    });
    const opened = await openLibrary(memorySolveStore(), storage);
    expect(opened.solves).toEqual([{ ...good, id: 1 }]);
  });

  it("moves nothing from damaged old data, and says nothing", async () => {
    const { storage } = local({ [OLD_KEY]: "{oops" });
    const opened = await openLibrary(memorySolveStore(), storage);
    expect(opened).toMatchObject({ solves: [], notices: [] });
  });

  it("times solves in local storage, with video off, when the store can't be opened", async () => {
    const { storage } = local();
    const opened = await openLibrary(memorySolveStore({ broken: true }), storage);
    expect(opened.solves).toEqual([]);
    expect(opened.notices).toEqual([
      "This browser's database (IndexedDB) can't be opened, so times are kept in local storage, which holds about 5,000 solves, and video can't be saved.",
    ]);
    await opened.store.add(saved(1), analysisFor(saved(1), 1_000, null));
    expect((await openLibrary(memorySolveStore({ broken: true }), storage)).solves).toEqual([saved(1)]);
  });

  it("keeps every time in local storage even when there is no room left for timing records", async () => {
    const { storage } = local();
    const full: Store = {
      ...storage,
      setItem: (k, v) => {
        if (k === "cubemetrics.analysis") throw new DOMException("full", "QuotaExceededError");
        storage.setItem(k, v);
      },
    };
    const opened = await openLibrary(memorySolveStore({ broken: true }), full);
    await opened.store.add(saved(1), analysisFor(saved(1), 1_000, null));
    await opened.store.add(saved(2), analysisFor(saved(2), 2_000, null));
    expect((await openLibrary(memorySolveStore({ broken: true }), full)).solves).toEqual([saved(1), saved(2)]);
  });
});

describe("solve store", () => {
  it("keeps solves, edits and saved videos across a restart", async () => {
    const store = memorySolveStore();
    const { storage } = local();
    const first = (await openLibrary(store, storage)).store;
    await first.add(saved(1, 12_000), analysisFor(saved(1, 12_000), 5_000, null));
    await first.update({ ...saved(1, 12_000), comment: "PB" });
    const result = await saveVideo(first, { ...saved(1, 12_000), comment: "PB" }, bytes(300), { cap: GB, saved: 0 });
    expect(result.ok).toBe(true);
    const restarted = await openLibrary(store, storage);
    expect(restarted.solves).toEqual([
      { ...saved(1, 12_000), comment: "PB", video: { id: "solve-1", bytes: 300, type: "video/webm" } },
    ]);
    expect((await restarted.store.loadVideo("solve-1"))?.size).toBe(300);
  });

  it("deletes a solve with its analysis and video", async () => {
    const store = memorySolveStore();
    await store.add(saved(1), analysisFor(saved(1), 0, null));
    const result = await saveVideo(store, saved(1), bytes(10), { cap: GB, saved: 0 });
    if (!result.ok) throw new Error(result.message);
    await removeSolve(store, result.solve);
    expect(await store.load()).toEqual([]);
    expect(await store.loadAnalysis(1)).toBeNull();
    expect(await store.loadVideo("solve-1")).toBeNull();
  });

  it("keeps a failed solve's readings named for the solve, and deletes them with it", async () => {
    const store = memorySolveStore();
    await store.add(saved(1), analysisFor(saved(1), 0, null));
    const clip = {
      name: "readings",
      scramble: "R U",
      startHold: "",
      moves: "",
      endsSolved: true,
      at: [1, 2],
      data: "AA",
    };
    await keepReadings(store, 1, clip);
    expect(JSON.parse(await (await loadReadings(store, 1))!.text())).toEqual({ ...clip, name: "solve-1" });
    expect(await loadReadings(store, 2)).toBeNull();
    await removeSolve(store, saved(1));
    expect(await loadReadings(store, 1)).toBeNull();
  });

  it("deletes a saved video but keeps the solve and its analysis", async () => {
    const store = memorySolveStore();
    await store.add(saved(1), analysisFor(saved(1), 0, null));
    const result = await saveVideo(store, saved(1), bytes(10), { cap: GB, saved: 0 });
    if (!result.ok) throw new Error(result.message);
    const kept = await removeVideo(store, result.solve);
    expect(kept).toEqual(saved(1));
    expect(await store.load()).toEqual([saved(1)]);
    expect(await store.loadAnalysis(1)).not.toBeNull();
    expect(await store.loadVideo("solve-1")).toBeNull();
  });

  it("leaves the solve in place when the browser's quota rejects the video", async () => {
    const store = memorySolveStore({ videoRoom: 100 });
    await store.add(saved(1), analysisFor(saved(1), 0, null));
    const result = await saveVideo(store, saved(1), bytes(500), { cap: GB, saved: 0 });
    expect(result).toEqual({
      ok: false,
      message: "Video not saved: the browser ran out of room for this site. Delete saved videos or free disk space.",
    });
    expect(await store.load()).toEqual([saved(1)]);
    expect(await store.loadVideo("solve-1")).toBeNull();
  });

  it("refuses video when the store has no room for it at all", async () => {
    const store = memorySolveStore({ video: false });
    const result = await saveVideo(store, saved(1), bytes(5), { cap: GB, saved: 0 });
    expect(result).toEqual({ ok: false, message: "Video not saved: this browser can't store video files." });
  });
});

describe("saved-video limit", () => {
  const estimate = { usage: 0, quota: 100 * GB };

  it("allows a video that brings saved video exactly to the limit", () => {
    expect(checkVideoSave({ size: 2 * GB, saved: 8 * GB, cap: 10 * GB, estimate })).toEqual({ ok: true });
  });

  it("refuses a video that would go over the limit, saying by how much and what to do", () => {
    expect(checkVideoSave({ size: 3 * GB, saved: 8 * GB, cap: 10 * GB, estimate })).toEqual({
      ok: false,
      message:
        "Video not saved: it would take saved video to 11.0 GB, over your 10.0 GB limit. Delete saved videos, or raise the limit in Settings.",
    });
    expect(checkVideoSave({ size: 2 * GB + 1, saved: 8 * GB, cap: 10 * GB, estimate }).ok).toBe(false);
  });

  it("refuses any video once the limit is reached", () => {
    expect(checkVideoSave({ size: 1, saved: 10 * GB, cap: 10 * GB, estimate }).ok).toBe(false);
  });

  it("refuses a video the browser's quota would reject", () => {
    expect(
      checkVideoSave({ size: 60 * 1_000_000, saved: 0, cap: 10 * GB, estimate: { usage: 990_000_000, quota: GB } }),
    ).toEqual({
      ok: false,
      message: "Video not saved: the browser has room for 10.0 MB more, and this video is 60.0 MB.",
    });
  });

  it("goes by the limit alone when the browser gives no estimate", () => {
    expect(checkVideoSave({ size: 5, saved: 0, cap: 10, estimate: null })).toEqual({ ok: true });
  });

  it("checks the limit before writing", async () => {
    const store = memorySolveStore();
    await store.add(saved(1), analysisFor(saved(1), 0, null));
    const result = await saveVideo(store, saved(1), bytes(11), { cap: 20, saved: 10 });
    expect(result.ok).toBe(false);
    expect(await store.loadVideo("solve-1")).toBeNull();
  });

  it("writes sizes in kB, MB and GB", () => {
    expect([formatBytes(900), formatBytes(12_345), formatBytes(3_400_000), formatBytes(10 * GB)]).toEqual([
      "900 B",
      "12.3 kB",
      "3.4 MB",
      "10.0 GB",
    ]);
  });
});

describe("persistent storage", () => {
  it("asks the browser once, remembers the answer, and reads it on later starts", async () => {
    const { map, storage } = local();
    const store = memorySolveStore({ grant: false });
    expect(await checkPersistence(store, storage)).toEqual({ granted: false, firstAsk: true });
    expect(store.persistRequests()).toBe(1);
    expect(await checkPersistence(store, storage)).toEqual({ granted: false, firstAsk: false });
    expect(store.persistRequests()).toBe(1);
    expect(map.get("cubemetrics.persistence")).toBe("denied");
  });

  it("reports storage that was granted", async () => {
    const { storage } = local();
    expect(await checkPersistence(memorySolveStore({ grant: true }), storage)).toEqual({
      granted: true,
      firstAsk: true,
    });
  });
});

describe("inOrder", () => {
  const timed = (id: number, date: number): SavedSolve => ({ id, date, ms: 9_000, penalty: "OK", scramble: "R" });
  const imported = (id: number, date: number): SavedSolve => ({ ...timed(id, date), imported: true });
  const ids = (...solves: SavedSolve[]) => inOrder(solves).map((s) => s.id);

  it("keeps the solves timed here in the order they were done, even if the computer's clock was set back", () => {
    expect(ids(timed(1, 500), timed(2, 100), timed(3, 600))).toEqual([1, 2, 3]);
  });

  it("puts imported solves among them by date", () => {
    expect(ids(timed(1, 100), timed(2, 300), imported(3, 400), imported(4, 200), imported(5, 50))).toEqual([
      5, 1, 4, 2, 3,
    ]);
  });

  it("puts a solve timed here before an imported one from the same second", () => {
    expect(ids(imported(2, 100), timed(1, 100))).toEqual([1, 2]);
  });
});
