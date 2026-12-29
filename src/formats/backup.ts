import { settingsFrom, type Settings } from "../settings/settings";
import { isSolve, ownIds } from "../storage/localSolves";
import { marksFrom, waysFrom, type Marks, type Ways } from "../training/progress";
import { triesFrom, type Try } from "../training/tries";
import { parseAnalysis, type AnalysisRecord, type SavedSolve, type StoredSolve } from "../storage/solveStore";

const VERSION = 1;

export interface BackupSolve {
  solve: SavedSolve;
  analysis: AnalysisRecord | null;
}

export interface Backup {
  settings: Settings | null;
  marks: Marks;
  ways: Ways;
  tries: readonly Try[];
  solves: BackupSolve[];
  unreadable: number;
}

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function withoutVideo({ video: _video, ...solve }: SavedSolve): SavedSolve {
  return solve;
}

export function writeBackup(backup: {
  savedAt: Date;
  settings: Settings;
  marks: Marks;
  ways: Ways;
  tries: readonly Try[];
  solves: readonly StoredSolve[];
}): string {
  return JSON.stringify({
    cubemetrics: VERSION,
    savedAt: backup.savedAt.toISOString(),
    settings: backup.settings,
    marks: backup.marks,
    ways: backup.ways,
    tries: backup.tries,
    solves: backup.solves.map(({ solve, analysis }) => ({ solve: withoutVideo(solve), analysis })),
  });
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function readBackup(text: string): Backup | "newer" | null {
  const file = parsed(text);
  if (!isFields(file) || typeof file.cubemetrics !== "number") return null;
  if (file.cubemetrics > VERSION) return "newer";
  if (!Array.isArray(file.solves)) return null;
  const entries = file.solves as unknown[];
  const readable = entries.flatMap((entry) =>
    isFields(entry) && isSolve(entry.solve) ? [{ solve: entry.solve, analysis: parseAnalysis(entry.analysis) }] : [],
  );
  const ids = ownIds(readable.map(({ solve }) => solve.id));
  return {
    settings: isFields(file.settings) ? settingsFrom(file.settings) : null,
    marks: marksFrom(file.marks),
    ways: waysFrom(file.ways),
    tries: triesFrom(file.tries),
    solves: readable.map(({ solve: { imported, ...solve }, analysis }, i) => ({
      solve: withoutVideo({ ...solve, id: ids[i]!, ...(imported === true ? { imported } : {}) }),
      analysis: analysis && { ...analysis, id: ids[i]! },
    })),
    unreadable: entries.length - readable.length,
  };
}
