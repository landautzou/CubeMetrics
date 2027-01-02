import { DEFAULTS } from "../settings/settings";
import { analysisFor } from "../storage/library";
import type { SavedSolve } from "../storage/solveStore";
import { readBackup, writeBackup, type Backup } from "./backup";

const solve = (id: number, more: Partial<SavedSolve> = {}): SavedSolve => ({
  id,
  ms: 10_000 + id,
  penalty: "OK",
  scramble: "R U R' U'",
  date: 1_797_484_800 + id,
  ...more,
});
const savedAt = new Date("2026-12-25T12:00:00Z");
const entry = (s: SavedSolve) => ({ solve: s, analysis: analysisFor(s, s.date * 1000, null) });
const read = (text: string) => readBackup(text) as Backup;
const altered = (change: (file: { solves: Record<string, unknown>[] } & Record<string, unknown>) => void) => {
  const file = JSON.parse(
    writeBackup({
      savedAt,
      settings: DEFAULTS,
      marks: {},
      ways: {},
      tries: [],
      solves: [entry(solve(1)), entry(solve(2))],
    }),
  );
  change(file);
  return JSON.stringify(file);
};

describe("a full backup", () => {
  it("gives back the solves with every mark, their analysis and the settings", () => {
    const solves = [
      solve(3, { penalty: "+2", comment: "good cross", imported: true }),
      solve(7, { session: "Slow", penalty: "DNF", wrongScramble: true, firstScramble: "F2 D" }),
    ].map(entry);
    solves[1]!.analysis = {
      ...solves[1]!.analysis,
      outcome: "full",
      colour: "D",
      moves: [{ move: "R", at: 120 }],
      steps: [{ name: "cross", start: 0, first: 120, end: 1_500, case: null, whole: null }],
    };
    const settings = { ...DEFAULTS, timerSize: 30, camera: false };
    const marks = { "PLL Na": "learning" } as const;
    const ways = { "PLL T": [{ moves: "R U R'", after: 2 }] };
    const tries = [{ key: "PLL T", ms: 1_500, at: 7 }];
    expect(read(writeBackup({ savedAt, settings, marks, ways, tries, solves }))).toEqual({
      settings,
      marks,
      ways,
      tries,
      solves,
      unreadable: 0,
    });
  });

  it("leaves out the link to a saved video, which the file does not hold", () => {
    const withVideo = solve(1, { video: { id: "solve-1", bytes: 10, type: "video/webm" } });
    const text = writeBackup({
      savedAt,
      settings: DEFAULTS,
      marks: {},
      ways: {},
      tries: [],
      solves: [entry(withVideo)],
    });
    expect(text).not.toContain("video/webm");
    expect(read(text).solves[0]!.solve).toEqual(solve(1));
  });

  it("skips and counts a solve that can't be read, and keeps the rest", () => {
    const backup = read(altered((file) => (file.solves[0]!.solve = { id: 1, ms: "fast" })));
    expect(backup.solves.map((s) => s.solve.id)).toEqual([2]);
    expect(backup.unreadable).toBe(1);
  });

  it("keeps a solve whose analysis can't be read", () => {
    const backup = read(altered((file) => (file.solves[0]!.analysis = { moves: 3 })));
    expect(backup.solves.map((s) => [s.solve.id, s.analysis === null])).toEqual([
      [1, true],
      [2, false],
    ]);
    expect(backup.unreadable).toBe(0);
  });

  it("gives a solve a new number when its number is missing or taken", () => {
    const backup = read(altered((file) => (file.solves[1]!.solve = { ...solve(2), id: 1 })));
    expect(backup.solves.map((s) => [s.solve.id, s.analysis!.id])).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it("goes without settings when the file has none, and falls back for one it can't read", () => {
    expect(read(altered((file) => delete file.settings)).settings).toBeNull();
    const bent = read(altered((file) => (file.settings = { ...DEFAULTS, timerSize: "huge", showAvg: false })));
    expect(bent.settings).toEqual({ ...DEFAULTS, showAvg: false });
  });

  it("reads a file from before the trainer, which has no case marks", () => {
    expect(read(altered((file) => delete file.marks)).marks).toEqual({});
  });

  it("knows a file that is not a backup, and one from a newer CubeMetrics", () => {
    for (const text of ["", "[]", "null", "{}", '{"session1":[]}', '{"cubemetrics":1}'])
      expect(readBackup(text)).toBeNull();
    expect(readBackup(altered((file) => (file.cubemetrics = 2)))).toBe("newer");
  });
});
