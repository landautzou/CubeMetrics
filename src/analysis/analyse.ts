import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, type Face, type Move } from "../cube/moves";
import type { MoveEvent, StepRecord } from "../storage/solveStore";
import { stepCases } from "../tracking/cases";
import { followHolds, holdMoves, nameMoves } from "../tracking/naming";
import { packClip, type PackedClip, type Reading } from "../tracking/readings";
import { streamTurns, type Gap } from "../tracking/reconstruct";
import { cfopSteps } from "../tracking/steps";
import { judgeEnding } from "../tracking/ending";
import type { Habits } from "./habits";

export interface AnalysisKit {
  habits: Habits;
  algorithms: readonly string[];
}

export interface Found {
  outcome: "full" | "partial";
  colour: Face | null;
  hold: Move[];
  start?: string;
  gaps?: Gap[];
  moves: MoveEvent[];
  steps: StepRecord[];
}

export type Analysed = { ok: true; found: Found } | { ok: false; reason: string; clip: PackedClip | null };

export const NOT_SEEN = "The cube was not seen during the solve.";
export const NO_FIT =
  "The turns could not be worked out: what the camera saw fits neither this scramble nor a cube left solved at the end.";
export const NO_TURN = "No turn was seen before the timer stopped.";

const isRotation = (move: string) => "xyz".includes(move[0]!);
const SOLVED = scrambleToFacelets("");

export function startAnalysis(scramble: string, kit: AnalysisKit) {
  const readings: Reading[] = [];
  const turns = streamTurns(scramble, { expectSolved: true, anyStart: true });
  const holds = followHolds(kit.habits.camera);

  return {
    cube: () => holds.name(turns.sofar()),
    push(reading: Reading) {
      readings.push(reading);
      turns.push(reading);
      holds.push(reading);
    },
    ending: (stop: number) => judgeEnding(readings, stop, scramble, turns.sofar()),
    finish(start: number): Analysed {
      if (readings.length === 0) return { ok: false, reason: NOT_SEEN, clip: null };
      const failed = (reason: string): Analysed => ({
        ok: false,
        reason,
        clip: packClip("readings", scramble, readings),
      });
      const found = turns.finish();
      if (found.outcome.kind === "noFit") return failed(NO_FIT);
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
      if (!moves.some((m) => !isRotation(m.move))) return failed(NO_TURN);
      const from = found.start ?? scramble;
      const steps = cfopSteps(from, moves, { start: 0, startHold: hold });
      return {
        ok: true,
        found: {
          outcome: found.outcome.kind,
          colour: steps?.colour ?? null,
          hold,
          ...(found.start === undefined ? {} : { start: found.start }),
          ...(found.gaps && {
            gaps: found.gaps.map(({ from, to }) => ({ from: Math.round(from - start), to: Math.round(to - start) })),
          }),
          moves: moves satisfies MoveEvent[],
          steps: steps ? stepCases(from, moves, steps, hold) : [],
        },
      };
    },
  };
}
