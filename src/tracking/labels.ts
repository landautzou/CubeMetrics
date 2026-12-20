import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, recentre, type Face, type Move } from "../cube/moves";
import { holdMoves } from "./naming";
import type { RecordedClip } from "./readings";
import type { Reconstruction } from "./reconstruct";

export interface FrameLabel {
  at: number;
  stickers: string;
  hold: Move[];
}

const NEAR = 150;
const UNDONE = 1000;
const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const SUFFIX = ["", "", "2", "'"] as const;

export function frameLabels(clip: RecordedClip, result: Reconstruction): FrameLabel[] | null {
  if (result.outcome.kind !== "full") return null;
  const turns = [...result.turns].sort((a, b) => a.at - b.at);
  let cube = recentre(scrambleToFacelets(clip.scramble));
  let held = applyMoves(scrambleToFacelets(clip.scramble), clip.startHold);
  const doubtful = turns.flatMap((first, i) => {
    let quarters = first.quarters;
    for (const later of turns.slice(i + 1)) {
      if (later.at - first.at > UNDONE) break;
      if (later.face !== first.face && later.face !== OPPOSITE[first.face]) break;
      if (later.face !== first.face) continue;
      quarters = (quarters + later.quarters) % 4;
      if (quarters === 0) return [[first.at - NEAR, later.at + NEAR] as const];
    }
    return [];
  });
  let nextTurn = 0;
  let nextMove = 0;
  return clip.readings.flatMap((reading) => {
    while (nextTurn < turns.length && turns[nextTurn]!.at <= reading.at) {
      const turn = turns[nextTurn++]!;
      cube = applyMoves(cube, [`${turn.face}${SUFFIX[turn.quarters]}` as Move]);
    }
    while (nextMove < result.moves.length && result.moves[nextMove]!.at <= reading.at) {
      held = applyMoves(held, [result.moves[nextMove++]!.move]);
    }
    const near = (at: number) => Math.abs(at - reading.at) <= NEAR;
    if (turns.some((t) => near(t.at)) || result.moves.some((m) => near(m.at))) return [];
    if (doubtful.some(([from, to]) => reading.at >= from && reading.at <= to)) return [];
    return [{ at: reading.at, stickers: cube, hold: holdMoves(held) }];
  });
}
