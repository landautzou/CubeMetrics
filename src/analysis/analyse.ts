import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, applyMoves, recentre, type Face, type Move } from "../cube/moves";
import type { MoveEvent, StepRecord } from "../storage/solveStore";
import { stepCases } from "../tracking/cases";
import { drillStep, type Drill } from "../tracking/drill";
import { holdMoves, moveOfTurn, nameMoves, turnsOfMove } from "../tracking/naming";
import { packClip, type PackedClip, type Reading } from "../tracking/readings";
import { streamTurns, type Gap } from "../tracking/reconstruct";
import { tidyTurns, type FaceTurn } from "../tracking/search";
import { cfopSteps, type TimedMove } from "../tracking/steps";
import { judgeEnding, type Ending } from "../tracking/ending";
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

const TURNS = FACE_ORDER.flatMap((face) => [face, `${face}2`, `${face}'`] as Move[]);

function withLastTurn(scramble: string, hold: readonly Move[], moves: readonly TimedMove[]): readonly TimedMove[] {
  const state = applyMoves(scrambleToFacelets(scramble), [...hold, ...moves.map((m) => m.move)]);
  const last = TURNS.find((turn) => recentre(applyMoves(state, [turn])) === SOLVED);
  return last === undefined ? moves : [...moves, { move: last, at: moves.at(-1)!.at }];
}

const EARLY_START = 300;

function fromStart(named: readonly TimedMove[], start: number): { hold: Move[]; moves: TimedMove[] } {
  let held = SOLVED;
  let next = 0;
  const misread: FaceTurn[] = [];
  for (const { move, at } of named) {
    if (at > start || (at >= start - EARLY_START && !isRotation(move))) break;
    misread.push(...turnsOfMove(held, move).map((turn) => ({ ...turn, at })));
    held = applyMoves(held, [move]);
    next++;
  }
  const left = tidyTurns(misread).map((turn) => ({ move: moveOfTurn(held, turn), at: turn.at }));
  return { hold: holdMoves(held), moves: [...left, ...named.slice(next)] };
}

export function startAnalysis(scramble: string, kit: AnalysisKit, drill: Drill | null = null) {
  const readings: Reading[] = [];
  const turns = streamTurns(scramble, { anyStart: true });

  return {
    push(reading: Reading) {
      readings.push(reading);
      turns.push(reading);
    },
    ending: (stop: number): Ending =>
      drill === null || drill.step === "pll" ? judgeEnding(readings, stop, turns.scramble(), turns.sofar()) : "DNF",
    finish(start: number, ending: Ending): Analysed {
      if (readings.length === 0) return { ok: false, reason: NOT_SEEN, clip: null };
      const failed = (reason: string): Analysed => ({
        ok: false,
        reason,
        clip: packClip("readings", scramble, readings),
      });
      const found = turns.finish({ ending });
      if (found.outcome.kind === "noFit") return failed(NO_FIT);
      const until = found.outcome.kind === "partial" ? found.outcome.until : Infinity;
      const seenFrom = found.seenFrom ?? -Infinity;
      const seen = readings.filter((r) => r.at >= seenFrom);
      const named = nameMoves(found.turns, seen, {
        uses: new Set(kit.habits.uses),
        camera: kit.habits.camera,
        algorithms: kit.algorithms,
      });
      const { hold, moves: made } = fromStart(named, Math.max(start, seenFrom));
      const inTime = made.filter((m) => m.at <= until);
      const lastTurn = inTime.map((m) => isRotation(m.move)).lastIndexOf(false);
      if (lastTurn < 0) return failed(NO_TURN);
      const moves = inTime.slice(0, lastTurn + 1).map(({ move, at }) => ({ move, at: Math.round(at - start) }));
      const from = found.start ?? scramble;
      const counted = ending === "+2" || found.oneTurnLeft ? withLastTurn(from, hold, moves) : moves;
      const opened = Math.max(0, Math.round(seenFrom - start));
      const drilled = drill && drillStep(drill, from, hold, moves);
      const steps = drill ? null : cfopSteps(from, counted, { start: opened, startHold: hold });
      const cases = steps ? stepCases(from, counted, steps, hold) : drilled ? [drilled] : [];
      const gaps = (found.gaps ?? [])
        .map((gap) => ({ from: Math.max(0, Math.round(gap.from - start)), to: Math.round(gap.to - start) }))
        .filter((gap) => gap.to > 0);
      return {
        ok: true,
        found: {
          outcome: found.outcome.kind,
          colour: steps?.colour ?? drill?.colour ?? null,
          hold,
          ...(found.start === undefined ? {} : { start: found.start }),
          ...(gaps.length > 0 && { gaps }),
          moves: moves satisfies MoveEvent[],
          steps: found.seenFrom === undefined ? cases : cases.filter((step) => step.end > opened),
        },
      };
    },
  };
}
