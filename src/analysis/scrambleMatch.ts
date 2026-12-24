import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre, type Move } from "../cube/moves";
import type { AnalysisRecord } from "../storage/solveStore";

const SOLVED = recentre(scrambleToFacelets(""));

export type EditMatch = "solved" | "+2" | "DNF" | "mismatch" | "unknown";

export type ReadScramble = { ok: true; scramble: string } | { ok: false; problem: string };

export function readScramble(text: string): ReadScramble {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { ok: false, problem: "Type a scramble." };
  const moves: Move[] = [];
  for (const token of tokens) {
    try {
      moves.push(...parseMoves(token));
    } catch {
      return { ok: false, problem: `"${token}" is not a move.` };
    }
    if (!/^[URFDLB]/.test(moves.at(-1)!)) return { ok: false, problem: `"${token}" is not a face turn.` };
  }
  return { ok: true, scramble: moves.join(" ") };
}

function cubeAfter(scramble: string, record: AnalysisRecord, until: number): string {
  const moves = record.moves.filter((m) => m.at <= until).map((m) => m.move);
  return recentre(applyMoves(scrambleToFacelets(scramble), parseMoves([...record.hold, ...moves].join(" "))));
}

export const startUnseen = ({ start, gaps }: AnalysisRecord): boolean => start !== undefined && gaps?.[0]?.from === 0;

export function compareEdit(first: string, edited: string, record: AnalysisRecord | null): EditMatch {
  if (record?.outcome !== "full" || record.moves.length === 0 || startUnseen(record)) return "unknown";
  const { ending, ms } = record;
  if (ending === undefined || ending === "unsure") return "unknown";
  if (ending === "solved")
    return [ms, Infinity].some((until) => cubeAfter(edited, record, until) === SOLVED) ? "solved" : "mismatch";
  const seen = cubeAfter(record.start ?? first, record, Infinity);
  return cubeAfter(edited, record, Infinity) === seen ? ending : "mismatch";
}

export function startedRight(record: AnalysisRecord): boolean | null {
  if (record.outcome === "failed" || startUnseen(record)) return null;
  if (record.start !== undefined) return false;
  return record.outcome === "full" && record.ending === "solved" ? true : null;
}
