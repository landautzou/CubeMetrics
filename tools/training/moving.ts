import { scrambleToFacelets } from "../../src/cube/cube";
import { applyMoves, recentre, stickerSources, type Face, type Move } from "../../src/cube/moves";
import type { RecordedClip } from "../../src/tracking/readings";
import type { FaceTurn } from "../../src/tracking/search";

const NEAR = 150;
const UNDONE = 1000;
const SUFFIX = ["", "", "2", "'"] as const;
const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };

/**
 * Labels for the frames too near a turn to be labelled whole. The stickers a turn moves are
 * "." from 150 ms before it to 150 ms after, and between two turns that undo each other; the
 * others do not move, so their colours are known. `still` holds the times labelled whole.
 */
export function movingLabels(clip: RecordedClip, found: readonly FaceTurn[], still: ReadonlySet<number>) {
  const turns = [...found].sort((a, b) => a.at - b.at);
  const spans = turns.map((turn, i) => {
    let quarters: number = turn.quarters;
    for (const later of turns.slice(i + 1)) {
      if (later.at - turn.at > UNDONE || (later.face !== turn.face && later.face !== OPPOSITE[turn.face])) break;
      if (later.face !== turn.face) continue;
      quarters = (quarters + later.quarters) % 4;
      if (quarters === 0) return { face: turn.face, from: turn.at - NEAR, to: later.at + NEAR };
    }
    return { face: turn.face, from: turn.at - NEAR, to: turn.at + NEAR };
  });
  const moved = (face: Face) => Array.from(stickerSources(face), (source, i) => source !== i);
  let cube = recentre(scrambleToFacelets(clip.scramble));
  let next = 0;
  return clip.readings.flatMap(({ at }) => {
    while (next < turns.length && turns[next]!.at <= at) {
      const turn = turns[next++]!;
      cube = applyMoves(cube, [`${turn.face}${SUFFIX[turn.quarters]}` as Move]);
    }
    if (still.has(at)) return [];
    const unsure = spans.filter((span) => at >= span.from && at <= span.to).map((span) => moved(span.face));
    const stickers = [...cube].map((colour, i) => (unsure.some((cells) => cells[i]) ? "." : colour)).join("");
    return [...stickers].filter((colour, i) => colour !== "." && i % 9 !== 4).length > 0 ? [{ at, stickers }] : [];
  });
}
