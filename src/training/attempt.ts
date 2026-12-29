import { firstTurns } from "../analysis/stepCost";
import type { AnalysisRecord, CaseKey } from "../storage/solveStore";
import type { CaseTime } from "./progress";

export type Seen =
  | { kind: "none" }
  | { kind: "reading" }
  | { kind: "read"; look: number; turn: number; moves: readonly string[] }
  | { kind: "unread"; reason: string; moves?: readonly string[] };

export interface Attempt {
  id: number;
  key: CaseKey;
  ms: number;
  moves: string;
  seen: Seen;
}

export const WRONG_START = "The cube did not match the scramble, so this try is not compared.";
export const NOT_REACHED = "The camera did not see it solved, so this try is not compared.";

export function seenIn(record: AnalysisRecord): Seen {
  if (record.outcome === "failed") return { kind: "unread", reason: record.reason ?? NOT_REACHED };
  if (record.start !== undefined) return { kind: "unread", reason: WRONG_START };
  const step = record.steps[0];
  if (!step) return { kind: "unread", reason: NOT_REACHED, moves: record.moves.map(({ move }) => move) };
  const first = firstTurns(record)[0]!;
  const moves = record.moves.filter(({ at }) => at <= step.end).map(({ move }) => move);
  return { kind: "read", look: first - step.start, turn: step.end - first, moves };
}

export interface Comparison {
  what: "turning" | "time";
  ms: number;
  solves: number;
  difference: number;
}

export function compared({ ms, seen }: Attempt, inSolves: CaseTime | undefined): Comparison | null {
  if (!inSolves || seen.kind === "reading" || seen.kind === "unread") return null;
  const [what, mine] = seen.kind === "read" ? (["turning", seen.turn] as const) : (["time", ms] as const);
  return { what, ms: mine, solves: inSolves.turn, difference: mine - inSolves.turn };
}

export const counts = ({ seen }: Pick<Attempt, "seen">) => seen.kind !== "unread" || seen.reason !== NOT_REACHED;

export function meanMs(attempts: readonly Attempt[]): number | null {
  const counted = attempts.filter(counts);
  return counted.length === 0 ? null : counted.reduce((sum, { ms }) => sum + ms, 0) / counted.length;
}
