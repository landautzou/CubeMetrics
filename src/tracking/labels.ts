import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, recentre, type Move } from "../cube/moves";
import { holdMoves } from "./naming";
import type { RecordedClip } from "./readings";
import type { Reconstruction } from "./reconstruct";

export interface FrameLabel {
  at: number;
  stickers: string;
  hold: Move[];
}

const NEAR = 150;

export function frameLabels(clip: RecordedClip, result: Reconstruction): FrameLabel[] | null {
  if (result.outcome.kind !== "full") return null;
  const moves = result.moves;
  let held = applyMoves(scrambleToFacelets(clip.scramble), clip.startHold);
  let next = 0;
  return clip.readings.flatMap((reading) => {
    while (next < moves.length && moves[next]!.at <= reading.at) held = applyMoves(held, [moves[next++]!.move]);
    if (moves.some((m) => Math.abs(m.at - reading.at) <= NEAR)) return [];
    return [{ at: reading.at, stickers: recentre(held), hold: holdMoves(held) }];
  });
}
