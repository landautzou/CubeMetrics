import type { Platform } from "../platform/browser";
import { readBackup, writeBackup, type Backup, type BackupSolve } from "../formats/backup";
import { exportCstimer, importCstimer, mark, notYetIn } from "../formats/cstimer";
import { backupFilename, cstimerFilename } from "../formats/filenames";
import { withSession } from "../stats/sessions";
import type { Settings } from "../settings/settings";
import { analysisFor } from "../storage/library";
import type { AnalysisRecord, SavedSolve, SolveStore } from "../storage/solveStore";
import type { Solve } from "../stats/stats";
import type { Training } from "../training/progress";
import type { Notify } from "./useNotices";

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));
const counted = (n: number, what: string) => `${n.toLocaleString("en-US")} ${what}${n === 1 ? "" : "s"}`;
const analyses = (n: number) => (n === 1 ? "1 analysis" : `${n} analyses`);

const listed = (parts: string[]) =>
  parts.length > 2 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts.join(" and ");

function sameSettings(a: Settings, b: Settings): boolean {
  return (Object.keys(a) as (keyof Settings)[]).every((key) => key === "camera" || a[key] === b[key]);
}

type Kept = Pick<Training, "marks" | "ways" | "tries">;

export function useTransfer(options: {
  deps: Pick<Platform, "confirm" | "download" | "today">;
  store: SolveStore;
  solves: SavedSolve[];
  session: string;
  settings: Settings;
  kept: Kept;
  onKept: (kept: Kept) => void;
  addAll: (more: readonly BackupSolve[], asTheyWere: boolean) => Promise<boolean>;
  onSettings: (settings: Settings) => void;
  onAdding: () => void;
  notify: Notify;
}) {
  const { deps, store, solves, settings, kept, addAll, notify } = options;

  const missingAnalyses = async (theirs: readonly BackupSolve[]): Promise<AnalysisRecord[]> => {
    const mine = new Map(solves.map((solve) => [mark(solve), solve]));
    const done = new Set((await store.analyses()).filter((a) => a.outcome !== "none").map((a) => a.id));
    return theirs.flatMap(({ solve, analysis }) => {
      const known = mine.get(mark(solve));
      if (!known || !analysis || analysis.outcome === "none" || done.has(known.id)) return [];
      return [{ ...analysis, id: known.id, penalty: known.penalty }];
    });
  };

  const add = async (name: string, file: Backup, asTheyWere: boolean, left: string[]) => {
    const wanted = new Set(
      notYetIn(
        solves,
        file.solves.map(({ solve }) => solve),
      ),
    );
    const fresh = file.solves.filter(({ solve }) => wanted.has(solve));
    const filling = await missingAnalyses(file.solves);
    const newMarks = Object.keys(file.marks).filter((key) => !(key in kept.marks)).length;
    const newWays = Object.keys(file.ways).filter((key) => !(key in kept.ways)).length;
    const myTries = new Set(kept.tries.map(({ at }) => at));
    const newTries = file.tries.filter(({ at }) => !myTries.has(at)).length;
    const known = file.solves.length - fresh.length;
    const beside = [
      known > 0 ? `${counted(known, "solve")} already in your list.` : "",
      ...left,
      file.unreadable > 0 ? `${counted(file.unreadable, "solve")} could not be read.` : "",
    ].filter(Boolean);
    const what = listed(
      [
        fresh.length > 0 ? counted(fresh.length, "solve") : "",
        filling.length > 0 ? analyses(filling.length) : "",
        newMarks > 0 ? counted(newMarks, "case mark") : "",
        newWays > 0 ? `your moves for ${counted(newWays, "case")}` : "",
        newTries > 0 ? counted(newTries, "practice time") : "",
      ].filter(Boolean),
    );
    const theirSettings = file.settings && !sameSettings(file.settings, settings) ? file.settings : null;
    if (!what && !theirSettings) return notify(["Nothing new to import.", ...beside].join(" "));
    const done: string[] = [];
    if (what) {
      if (!deps.confirm([`Add ${what} from ${name}?`, ...beside].join(" "))) return;
      options.onAdding();
      if (fresh.length > 0 && !(await addAll(fresh, asTheyWere))) return;
      for (const record of filling) await store.saveAnalysis(record);
      if (newMarks + newWays + newTries > 0) options.onKept(file);
      done.push(`${what} imported.`);
    }
    if (theirSettings && deps.confirm(`Use the settings from ${name} too? They replace the ones you have now.`)) {
      options.onSettings({ ...theirSettings, camera: settings.camera });
      done.push("Settings imported.");
    }
    if (done.length > 0) notify(done.join(" "));
  };

  const importFile = async (file: File) => {
    const text = await file.text().catch(() => "");
    const backup = readBackup(text);
    if (backup === "newer")
      return notify(`${file.name} was made by a newer CubeMetrics. Reload this page, then import it again.`);
    const cstimer = backup ? null : importCstimer(text);
    if (!backup && !cstimer)
      return notify(
        `${file.name} is neither a CubeMetrics backup nor a cstimer export. In cstimer, use Export, then Export to file.`,
      );
    try {
      if (backup) return await add(file.name, backup, solves.length === 0, []);
      const { solves: theirs, sessions, otherPuzzles, unreadable } = cstimer!;
      const left = [
        sessions.length > 0 ? `They go into ${counted(sessions.length, "session")}: ${listed(sessions)}.` : "",
        otherPuzzles > 0 ? `${counted(otherPuzzles, "session")} of other puzzles left out.` : "",
      ].filter(Boolean);
      const placed = (solve: Solve) => (sessions.length > 0 ? solve : withSession(solve, options.session));
      const read = theirs.map((solve) => ({ solve: { ...placed(solve), id: 0 }, analysis: null }));
      await add(file.name, { settings: null, marks: {}, ways: {}, tries: [], solves: read, unreadable }, false, left);
    } catch (error) {
      notify(`The import did not finish: ${reason(error)}`, { keep: true });
    }
  };

  const backUp = async (): Promise<boolean> => {
    try {
      const analysed = new Map((await store.analyses()).map((record) => [record.id, record]));
      const stored = solves.map((solve) => ({
        solve,
        analysis: analysed.get(solve.id) ?? analysisFor(solve, solve.date * 1000, null),
      }));
      const now = deps.today();
      deps.download(backupFilename(now), writeBackup({ savedAt: now, settings, ...kept, solves: stored }));
      return true;
    } catch (error) {
      notify(`The backup could not be made: ${reason(error)}`, { keep: true });
      return false;
    }
  };

  const exportAll = () => deps.download(cstimerFilename(deps.today()), exportCstimer(solves));

  return { importFile, exportAll, backUp };
}
