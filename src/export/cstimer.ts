import { computeStats, type Penalty, type Solve } from "../stats/stats";

// cstimer stores the penalty beside the raw time: 0 for OK, 2000 for +2, -1 for DNF.
const PENALTY_CODE: Record<Penalty, number> = { OK: 0, "+2": 2000, DNF: -1 };

/**
 * The text of a cstimer export file holding every solve as session 1. cstimer's
 * own settings are left out; sessionData describes the one session.
 */
export function exportCstimer(solves: Solve[]): string {
  const session1 = solves.map((s) => [[PENALTY_CODE[s.penalty], s.ms], s.scramble, s.comment ?? "", s.date]);
  const stats = computeStats(solves);
  const dnfs = solves.filter((s) => s.penalty === "DNF").length;
  const session: Record<string, unknown> = { name: 1, opt: {}, rank: 1 };
  if (solves.length) {
    session.stat = [solves.length, dnfs, stats.mean ?? -1];
    session.date = [solves[0]!.date, solves.at(-1)!.date];
  }
  return JSON.stringify({ session1, properties: { sessionData: JSON.stringify({ 1: session }) } });
}
