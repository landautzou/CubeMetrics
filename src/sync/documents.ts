import { settingsFrom, type Settings } from "../settings/settings";
import { marksFrom, waysFrom, type Training } from "../training/progress";
import { triesFrom, withTries } from "../training/tries";
import { printOf } from "./content";
import type { Journal } from "./journal";

export type DocumentName = "settings" | "training";
export type Kept = Pick<Training, "marks" | "ways" | "tries">;

export interface DocumentServer {
  documents: () => Promise<{ name: string; data: unknown }[]>;
  saveDocument: (name: DocumentName, data: unknown) => Promise<void>;
}

export interface LocalDocument<T> {
  name: DocumentName;
  mine: () => T;
  read: (raw: unknown) => T;
  both: ((mine: T, theirs: T) => T) | null;
  take: (data: T) => void;
}

const isFields = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

export type SharedSettings = Partial<Settings>;

export function sharedSettings(settings: Settings): SharedSettings {
  const { camera: _camera, background: _background, textFont: _textFont, ...shared } = settings;
  return shared;
}

export function settingsFromAccount(raw: unknown): SharedSettings {
  const shared = sharedSettings(settingsFrom(raw));
  return Object.fromEntries(Object.entries(shared).filter(([key]) => isFields(raw) && key in raw));
}

export const keptFrom = (raw: unknown): Kept => {
  const { marks, ways, tries } = isFields(raw) ? raw : {};
  return { marks: marksFrom(marks), ways: waysFrom(ways), tries: triesFrom(tries) };
};

export const bothKept = (mine: Kept, theirs: Kept): Kept => ({
  marks: { ...theirs.marks, ...mine.marks },
  ways: { ...theirs.ways, ...mine.ways },
  tries: withTries(mine.tries, theirs.tries),
});

export async function syncDocument<T>(
  server: DocumentServer,
  document: LocalDocument<T>,
  saved: readonly { name: string; data: unknown }[],
  journal: Journal,
): Promise<Journal> {
  const { name, both } = document;
  const mine = document.mine();
  const minePrint = printOf(mine);
  const before = journal.documents[name];
  const noted = (print: string): Journal => ({ ...journal, documents: { ...journal.documents, [name]: print } });
  const found = saved.find((one) => one.name === name);
  if (!found) {
    await server.saveDocument(name, mine);
    return noted(minePrint);
  }
  const theirs = document.read(found.data);
  const theirPrint = printOf(theirs);
  if (theirPrint === minePrint) return noted(minePrint);
  const iChangedIt = before !== minePrint;
  if (iChangedIt && before === theirPrint) {
    await server.saveDocument(name, mine);
    return noted(minePrint);
  }
  if (iChangedIt && both) {
    const merged = both(mine, theirs);
    const print = printOf(merged);
    if (print !== minePrint) document.take(merged);
    if (print !== theirPrint) await server.saveDocument(name, merged);
    return noted(print);
  }
  if (iChangedIt && before !== undefined) {
    await server.saveDocument(name, mine);
    return noted(minePrint);
  }
  document.take(theirs);
  return noted(theirPrint);
}
