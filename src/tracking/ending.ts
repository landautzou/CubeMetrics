import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, applyMoves, recentre, type Move } from "../cube/moves";
import type { Reading } from "./readings";
import { frameFits, type FaceTurn } from "./search";

export type Ending = "solved" | "+2" | "DNF" | "unsure";

const BEFORE_STOP = 50;
const AFTER_STOP = 300;
const LEAST_FRAMES = 3;
const LEAST_FIT = 6;
const LEAST_LEAD = 1.5;
const LEAST_LEAD_AGREED = 0.75;

const SOLVED = recentre(scrambleToFacelets(""));
const SUFFIX = { 1: "", 2: "2", 3: "'" } as const;
const ONE_TURN = FACE_ORDER.flatMap((face) => [face, `${face}2`, `${face}'`] as Move[]).map((move) =>
  applyMoves(SOLVED, [move]),
);

export function oneTurnEnd(seen: readonly Reading[], tracked: string): string | null {
  if (seen.length < LEAST_FRAMES) return null;
  const [best, next] = ranked(seen, tracked);
  if (best!.fit < LEAST_FIT || best!.fit - next!.fit < LEAST_LEAD) return null;
  return ONE_TURN.includes(best!.state) ? best!.state : null;
}

const ranked = (seen: readonly Reading[], tracked: string) =>
  [...new Set([SOLVED, ...ONE_TURN, tracked])]
    .map((state) => ({ state, fit: fitOf(state, seen) }))
    .sort((a, b) => b.fit - a.fit);

function fitOf(state: string, seen: readonly Reading[]): number {
  return seen.reduce((sum, reading) => sum + frameFits([reading], state, [])[0]!.score, 0) / seen.length;
}

export function judgeEnding(
  readings: readonly Reading[],
  stop: number,
  scramble: string,
  turns: readonly FaceTurn[],
): Ending {
  const seen = readings.filter((r) => r.at >= stop - BEFORE_STOP && r.at <= stop + AFTER_STOP);
  if (seen.length < LEAST_FRAMES) return "unsure";
  const made = turns.filter((turn) => turn.at <= stop).map((turn) => `${turn.face}${SUFFIX[turn.quarters]}` as Move);
  const tracked = applyMoves(recentre(scrambleToFacelets(scramble)), made);
  const [best, next] = ranked(seen, tracked);
  const agreed = best!.state === tracked && ONE_TURN.includes(tracked);
  const least = agreed ? LEAST_LEAD_AGREED : LEAST_LEAD;
  if (best!.fit < LEAST_FIT || best!.fit - next!.fit < least) return "unsure";
  if (best!.state === SOLVED) return "solved";
  if (best!.state !== tracked) return "unsure";
  return agreed ? "+2" : "DNF";
}
