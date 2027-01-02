import { MAIN, inSession, sessionName, sessionsIn } from "../stats/sessions";
import { computeStats, type Penalty, type Solve } from "../stats/stats";

const PENALTY_CODE: Record<Penalty, number> = { OK: 0, "+2": 2000, DNF: -1 };

function aboutSession(solves: Solve[], name: string | number, rank: number): Record<string, unknown> {
  const about = { name, opt: {}, rank };
  if (solves.length === 0) return about;
  const dnfs = solves.filter((s) => s.penalty === "DNF").length;
  return {
    ...about,
    stat: [solves.length, dnfs, computeStats(solves).mean ?? -1],
    date: [solves[0]!.date, solves.at(-1)!.date],
  };
}

export function exportCstimer(solves: Solve[]): string {
  const names = sessionsIn(solves, solves.length === 0 ? MAIN : (solves[0]!.session ?? MAIN)).map(({ name }) => name);
  const sessions = names.map((name, i) => ({ number: i + 1, name, solves: inSession(solves, name) }));
  const title = (name: string) => (name === MAIN && names.length === 1 ? 1 : name);
  const details = sessions.map((s) => [s.number, aboutSession(s.solves, title(s.name), s.number)]);
  const rows = (of: Solve[]) => of.map((s) => [[PENALTY_CODE[s.penalty], s.ms], s.scramble, s.comment ?? "", s.date]);
  return JSON.stringify({
    ...Object.fromEntries(sessions.map((s) => [`session${s.number}`, rows(s.solves)])),
    properties: { sessionData: JSON.stringify(Object.fromEntries(details)) },
  });
}

const THREE_BY_THREE = [undefined, "", "333", "333o", "333noob"];

export interface CstimerFile {
  solves: Solve[];
  sessions: string[];
  otherPuzzles: number;
  unreadable: number;
}

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function parsed(text: unknown): unknown {
  if (typeof text !== "string") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function scrambleType(details: unknown, session: string): unknown {
  const about = isFields(details) ? details[session] : null;
  return isFields(about) && isFields(about.opt) ? about.opt.scrType : undefined;
}

function nameOf(details: unknown, session: string): string {
  const about = isFields(details) ? details[session] : null;
  const name = isFields(about) && typeof about.name === "string" ? sessionName(about.name) : "";
  return name === "" || /^\d+$/.test(name) ? `Session ${name || session}` : name;
}

function readSolve(entry: unknown): Solve | null {
  if (!Array.isArray(entry) || !Array.isArray(entry[0])) return null;
  const [[code, time], scramble, comment, date] = entry as [unknown[], unknown, unknown, unknown];
  if (!Number.isSafeInteger(time) || (time as number) <= 0 || !Number.isSafeInteger(code) || (code as number) < -1)
    return null;
  if (typeof scramble !== "string" || !Number.isSafeInteger(date) || (date as number) < 0) return null;
  const added = Math.max(0, code as number);
  return {
    ms: (time as number) + Math.max(0, added - PENALTY_CODE["+2"]),
    penalty: code === PENALTY_CODE.DNF ? "DNF" : added > 0 ? "+2" : "OK",
    scramble: scramble.trim(),
    date: date as number,
    ...(typeof comment === "string" && comment ? { comment } : {}),
  };
}

export function importCstimer(text: string): CstimerFile | null {
  const file = parsed(text);
  if (!isFields(file)) return null;
  const sessions = Object.entries(file).flatMap(([key, entries]) => {
    const session = /^session(\d+)$/.exec(key)?.[1];
    return session && Array.isArray(entries) ? [{ session, entries: entries as unknown[] }] : [];
  });
  if (sessions.length === 0) return null;
  const details = isFields(file.properties) ? parsed(file.properties.sessionData) : null;
  const wanted = sessions.filter(({ session }) =>
    (THREE_BY_THREE as unknown[]).includes(scrambleType(details, session)),
  );
  const filled = wanted.filter(({ entries }) => entries.length > 0);
  const apart = filled.length > 1;
  const read = filled.flatMap(({ session, entries }) => {
    const name = nameOf(details, session);
    return entries.map((entry) => {
      const solve = readSolve(entry);
      return solve && apart && name !== MAIN ? { ...solve, session: name } : solve;
    });
  });
  const solves = read.filter((solve) => solve !== null).sort((a, b) => a.date - b.date);
  return {
    solves,
    sessions: apart ? [...new Set(filled.map(({ session }) => nameOf(details, session)))] : [],
    otherPuzzles: sessions.filter((s) => s.entries.length > 0 && !wanted.includes(s)).length,
    unreadable: read.length - solves.length,
  };
}

export const mark = (solve: Solve) => `${solve.date} ${solve.ms} ${solve.firstScramble ?? solve.scramble}`;

export function notYetIn(mine: readonly Solve[], theirs: readonly Solve[]): Solve[] {
  const seen = new Set(mine.map(mark));
  return theirs.filter((solve) => {
    const known = seen.has(mark(solve));
    seen.add(mark(solve));
    return !known;
  });
}
