export interface Journal {
  user: string;
  device: string;
  cursor: number;
  known: Readonly<Record<string, string>>;
  documents: Readonly<Record<string, string>>;
}

export const newJournal = (user: string, device: string): Journal => ({
  user,
  device,
  cursor: 0,
  known: {},
  documents: {},
});

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isPrints = (value: unknown): value is Record<string, string> =>
  isFields(value) && Object.values(value).every((print) => typeof print === "string");

export function journalFrom(raw: unknown): Journal | null {
  if (!isFields(raw)) return null;
  const { user, device, cursor, known, documents } = raw;
  if (typeof user !== "string" || typeof device !== "string" || !Number.isSafeInteger(cursor)) return null;
  if (!isPrints(known) || !isPrints(documents)) return null;
  return { user, device, cursor: cursor as number, known, documents };
}

export const keysFrom = (raw: unknown): string[] =>
  Array.isArray(raw) ? (raw as unknown[]).filter((key) => typeof key === "string") : [];
