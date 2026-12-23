import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, recentre, type Face, type Move } from "../cube/moves";
import type { MoveEvent, StepRecord } from "../storage/solveStore";
import { stepCases } from "../tracking/cases";
import { holdMoves, nameMoves } from "../tracking/naming";
import type { Reading } from "../tracking/readings";
import { streamTurns } from "../tracking/reconstruct";
import { cfopSteps } from "../tracking/steps";
import type { Habits } from "./habits";

export interface AnalysisKit {
  habits: Habits;
  algorithms: readonly string[];
}

export interface Found {
  outcome: "full" | "partial";
  colour: Face | null;
  hold: Move[];
  moves: MoveEvent[];
  steps: StepRecord[];
}

export type Analysed = { ok: true; found: Found } | { ok: false; reason: string };

export const NOT_SEEN = "The cube was not seen during the solve.";
export const NO_FIT = "The turns could not be worked out from what the camera saw.";
export const NO_TURN = "No turn was seen before the timer stopped.";

const isRotation = (move: string) => "xyz".includes(move[0]!);
const SUFFIX = { 1: "", 2: "2", 3: "'" } as const;
const SOLVED = scrambleToFacelets("");

export function startAnalysis(scramble: string, kit: AnalysisKit) {
  const readings: Reading[] = [];
  const turns = streamTurns(scramble, { expectSolved: true });
  const start = recentre(scrambleToFacelets(scramble));

  return {
    cube: () =>
      applyMoves(
        start,
        turns.sofar().map((t) => `${t.face}${SUFFIX[t.quarters]}` as Move),
      ),
    push(reading: Reading) {
      readings.push(reading);
      turns.push(reading);
    },
    finish(start: number): Analysed {
      if (readings.length === 0) return { ok: false, reason: NOT_SEEN };
      const found = turns.finish();
      if (found.outcome.kind === "noFit") return { ok: false, reason: NO_FIT };
      const until = found.outcome.kind === "partial" ? found.outcome.until : Infinity;
      const named = nameMoves(found.turns, readings, {
        uses: new Set(kit.habits.uses),
        camera: kit.habits.camera,
        algorithms: kit.algorithms,
      });
      const held = named.filter((m) => m.at < start && isRotation(m.move)).map((m) => m.move);
      const hold = holdMoves(applyMoves(SOLVED, held));
      const moves = named
        .filter((m) => m.at <= until && !(m.at < start && isRotation(m.move)))
        .map(({ move, at }) => ({ move, at: Math.round(at - start) }));
      if (!moves.some((m) => !isRotation(m.move))) return { ok: false, reason: NO_TURN };
      const steps = cfopSteps(scramble, moves, { start: 0, startHold: hold });
      return {
        ok: true,
        found: {
          outcome: found.outcome.kind,
          colour: steps?.colour ?? null,
          hold,
          moves: moves satisfies MoveEvent[],
          steps: steps ? stepCases(scramble, moves, steps, hold) : [],
        },
      };
    },
  };
}
