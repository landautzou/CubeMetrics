import type { BackupSolve } from "../formats/backup";
import { isSolve } from "../storage/localSolves";
import { parseAnalysis, type AnalysisRecord, type SavedSolve } from "../storage/solveStore";
import type { Solve } from "../stats/stats";
import { contentOf, isBlank, keyOf, solvePrint } from "./content";
import type { Journal } from "./journal";

export interface Upload {
  key: string;
  device: string;
  deleted: boolean;
  solve: Solve | null;
  analysis: AnalysisRecord | null;
}

export interface Row {
  key: string;
  seq: number;
  deleted: boolean;
  solve: unknown;
  analysis: unknown;
}

export interface SolveServer {
  changes: (after: number, notFrom: string) => Promise<Row[]>;
  save: (rows: Upload[]) => Promise<void>;
}

export interface Changes {
  add: BackupSolve[];
  update: (BackupSolve & { was: SavedSolve })[];
  remove: SavedSolve[];
}

export interface LocalSolves {
  load: () => Promise<SavedSolve[]>;
  analyses: () => Promise<AnalysisRecord[]>;
  take: (changes: Changes) => Promise<void>;
}

const BATCH = 200;
const MOST_SOLVE = 30_000;
const MOST_ANALYSIS = 150_000;
const UNSTORABLE = /\0|\p{Surrogate}/u;

const sizeOf = (value: unknown) => JSON.stringify(value).length;
const canGo = ({ scramble, firstScramble = "", comment = "", session = "" }: Solve) =>
  !UNSTORABLE.test(scramble + firstScramble + comment + session) &&
  scramble.length + firstScramble.length + comment.length < MOST_SOLVE;
const sendable = (analysis: AnalysisRecord | null) =>
  isBlank(analysis) || sizeOf(analysis) > MOST_ANALYSIS ? null : numbered(analysis, 1);

interface Entry {
  solve: SavedSolve;
  analysis: AnalysisRecord | null;
  print: string;
}

async function entriesOf(local: LocalSolves): Promise<Map<string, Entry>> {
  const [solves, analyses] = await Promise.all([local.load(), local.analyses()]);
  const analysed = new Map(analyses.map((record) => [record.id, record]));
  const entries = new Map<string, Entry>();
  for (const solve of solves) {
    const analysis = analysed.get(solve.id) ?? null;
    const key = keyOf(solve);
    if (!entries.has(key)) entries.set(key, { solve, analysis, print: solvePrint(solve, analysis) });
  }
  return entries;
}

function readable({ solve, analysis }: Row): { solve: Solve; analysis: AnalysisRecord | null } | null {
  return isSolve(solve) ? { solve: contentOf(solve), analysis: parseAnalysis(analysis) } : null;
}

async function allChanges(server: SolveServer, journal: Journal): Promise<{ rows: Map<string, Row>; cursor: number }> {
  const rows = new Map<string, Row>();
  let { cursor } = journal;
  for (;;) {
    const page = await server.changes(cursor, journal.device);
    if (page.length === 0) return { rows, cursor };
    for (const row of page) {
      rows.set(row.key, row);
      cursor = Math.max(cursor, row.seq);
    }
  }
}

const numbered = (analysis: AnalysisRecord | null, id: number) => analysis && { ...analysis, id };

function sinceLost(
  journal: Journal,
  entries: ReadonlyMap<string, Entry>,
  deleted: ReadonlySet<string>,
  device: string,
) {
  const kept = Object.entries(journal.known).filter(([key]) => entries.has(key) || deleted.has(key));
  if (kept.length === Object.keys(journal.known).length) return journal;
  return { ...journal, device, cursor: 0, known: Object.fromEntries(kept) };
}

export async function syncSolves(options: {
  server: SolveServer;
  local: LocalSolves;
  journal: Journal;
  deleted: () => readonly string[];
  newDevice: () => string;
  onJournal: (journal: Journal) => void;
}): Promise<{ journal: Journal; left: number }> {
  const { server, local, onJournal } = options;
  const entries = await entriesOf(local);
  const deleted = new Set(options.deleted());
  let journal = sinceLost(options.journal, entries, deleted, options.newDevice());
  const { rows, cursor } = await allChanges(server, journal);

  const known = new Map(Object.entries(journal.known));
  const changes: Changes = { add: [], update: [], remove: [] };
  for (const [key, row] of rows) {
    const mine = entries.get(key);
    if (row.deleted) {
      known.delete(key);
      deleted.delete(key);
      entries.delete(key);
      if (mine) changes.remove.push(mine.solve);
      continue;
    }
    const theirs = readable(row);
    if (!theirs || deleted.has(key)) continue;
    const print = solvePrint(theirs.solve, theirs.analysis);
    if (!mine) changes.add.push({ solve: { ...theirs.solve, id: 0 }, analysis: theirs.analysis });
    else if (print !== mine.print) {
      const before = known.get(key);
      const iChangedIt = before !== undefined && before !== mine.print;
      const [first, second] = iChangedIt ? [mine, theirs] : [theirs, mine];
      const { video, imported } = mine.solve;
      const solve: SavedSolve = {
        ...contentOf(first.solve),
        id: mine.solve.id,
        ...(video ? { video } : {}),
        ...(imported ? { imported } : {}),
      };
      const analysis = numbered(isBlank(first.analysis) ? second.analysis : first.analysis, solve.id);
      const merged = { solve, analysis, print: solvePrint(solve, analysis) };
      entries.set(key, merged);
      if (merged.print !== mine.print)
        changes.update.push({ was: mine.solve, solve, analysis: isBlank(analysis) ? null : analysis });
    }
    known.set(key, print);
  }
  if (changes.add.length + changes.update.length + changes.remove.length > 0) await local.take(changes);

  const note = () => {
    journal = { ...journal, cursor, known: Object.fromEntries(known) };
    onJournal(journal);
  };
  note();

  const uploads: Upload[] = [...deleted].map((key) => ({
    key,
    device: journal.device,
    deleted: true,
    solve: null,
    analysis: null,
  }));
  let left = 0;
  for (const [key, { solve, analysis, print }] of entries) {
    if (deleted.has(key) || known.get(key) === print) continue;
    if (!canGo(solve)) left++;
    else
      uploads.push({
        key,
        device: journal.device,
        deleted: false,
        solve: contentOf(solve),
        analysis: sendable(analysis),
      });
  }
  for (let i = 0; i < uploads.length; i += BATCH) {
    const batch = uploads.slice(i, i + BATCH);
    await server.save(batch);
    for (const { key } of batch) {
      const saved = entries.get(key);
      if (saved && !deleted.has(key)) known.set(key, saved.print);
      else known.delete(key);
    }
    note();
  }
  return { journal, left };
}
