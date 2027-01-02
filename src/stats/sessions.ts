import type { Solve } from "./stats";

export const MAIN = "Main";
const LONGEST = 40;

export interface Session {
  name: string;
  count: number;
}

export const sessionOf = (solve: Solve) => solve.session ?? MAIN;

export const sessionName = (typed: string) => typed.replace(/\s+/g, " ").trim().slice(0, LONGEST).trim();

export function withSession<T extends Solve>(solve: T, name: string): T {
  const { session: _session, ...rest } = solve;
  return (name === MAIN ? rest : { ...rest, session: name }) as T;
}

export const inSession = <T extends Solve>(solves: readonly T[], name: string): T[] =>
  solves.filter((solve) => sessionOf(solve) === name);

export function sessionsIn(solves: readonly Solve[], current: string): Session[] {
  const counts = new Map<string, number>([[MAIN, 0]]);
  for (const solve of solves) counts.set(sessionOf(solve), (counts.get(sessionOf(solve)) ?? 0) + 1);
  if (!counts.has(current)) counts.set(current, 0);
  return [...counts]
    .map(([name, count]) => ({ name, count }))
    .filter(({ name, count }) => count > 0 || name === current);
}
