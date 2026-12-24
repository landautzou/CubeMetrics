import { applyMoves, invertMoves, parseMoves, type Face, type Move } from "../cube/moves";
import { scrambleToFacelets } from "../cube/cube";
import { quarterTurns } from "../cube/quarterTurns";
import { shortestCross } from "./crossSolver";
import { isSeen } from "./speed";
import type { AnalysisRecord, StepRecord } from "../storage/solveStore";
import { stepReached, type StepName } from "../tracking/steps";

const DOUBLE_SLOTS = 1.4;
const SLOWEST_TURN = 400;
const YOUR_TURN = 150;
const TURN_THEN_REST = 2;
const SLOT_FILLED = 0.85;

const TILTS: readonly Move[][] = [[], ["x2"], ["x"], ["x'"], ["z"], ["z'"]];
const TOP_TURNS: readonly Move[][] = [[], ["U"], ["U'"], ["U2"]];
const VIEWS: readonly Move[][] = [[], ["y"], ["y'"], ["y2"]];
const TOP_CENTRE = 4;
const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };

const isDouble = (move: string) => /2'?$/.test(move);
const slotsOf = (move: string) => (isDouble(move) ? DOUBLE_SLOTS : 1);

export const slotCount = (alg: readonly string[]) => alg.reduce((sum, move) => sum + slotsOf(move), 0);

interface Turned {
  move: string;
  done: number;
  quick: number;
  byHand: number;
}

export interface Timeline {
  turns: readonly string[];
  moves: readonly (Omit<Turned, "move"> & { before: number; quarters: number })[];
}

function timeline(moves: readonly Turned[]): Timeline {
  const turns: string[] = [];
  const timed = moves.map(({ move, ...times }) => {
    const before = turns.length;
    turns.push(...quarterTurns(move));
    return { ...times, before, quarters: turns.length - before };
  });
  return { turns, moves: timed };
}

export function yoursTimeline({ moves, gaps }: Pick<AnalysisRecord, "moves" | "gaps">): Timeline {
  const doneAt = moves.map(({ at }) => gapAt(at, gaps)?.to ?? at);
  return timeline(
    moves.map(({ move, at }, i) => {
      const done = doneAt[i]!;
      const room = isSeen(at, gaps) ? done - (doneAt[i - 1] ?? 0) : 0;
      const slots = slotsOf(move);
      return { move, done, quick: Math.min(room, YOUR_TURN * slots), byHand: Math.min(room, SLOWEST_TURN * slots) };
    }),
  );
}

export function betterTimeline(alg: readonly string[], tps: number): Timeline {
  const filled = Math.min(SLOT_FILLED, (SLOWEST_TURN * tps) / 1000);
  let begins = 0;
  return timeline(
    alg.map((move) => {
      const quick = filled * slotsOf(move);
      const done = begins + quick;
      begins += slotsOf(move);
      return { move, done, quick, byHand: quick };
    }),
  );
}

const movesDone = ({ moves }: Timeline, at: number) => moves.filter(({ done }) => done <= at).length;

export function turnsMade(line: Timeline, at: number, movedTo: number | null = null): number {
  const made = movesDone(line, at);
  const move = line.moves[made];
  if (!move) return line.turns.length;
  const byHand = movedTo !== null && movesDone(line, movedTo) === made;
  const takes = byHand ? move.byHand : move.quick;
  const passed = at - (move.done - takes);
  if (passed <= 0) return move.before;
  const quarters = (passed / takes) * move.quarters;
  const whole = Math.floor(quarters);
  const share = quarters - whole;
  return move.before + whole + (byHand ? share : Math.min(1, share * TURN_THEN_REST));
}

export interface Run {
  start: string;
  moves: readonly string[];
}

function stateAfter(moves: string): string | null {
  try {
    return applyMoves(scrambleToFacelets(""), parseMoves(moves));
  } catch {
    return null;
  }
}
const tiltToTop = (state: string, top: Face) => TILTS.find((tilt) => applyMoves(state, tilt)[TOP_CENTRE] === top) ?? [];

function fitted(
  step: { colour: Face; name: StepName; start: string },
  alg: readonly Move[],
): Pick<Run, "moves"> | null {
  const reached = stepReached(step.colour, step.name === "corners" ? ["corners", "pll"] : [step.name]);
  const start = stateAfter(step.start);
  if (start === null) return null;
  const tilt = tiltToTop(start, OPPOSITE[step.colour]);
  const endings = step.name === "pll" || step.name === "corners" ? TOP_TURNS : [[]];
  const ways = VIEWS.flatMap((view) => TOP_TURNS.map((turn) => [...tilt, ...view, ...turn]));
  const shortestFirst = ways
    .flatMap((way) => endings.map((ending) => ({ way, ending })))
    .sort((a, b) => a.way.length + a.ending.length - b.way.length - b.ending.length);
  for (const { way, ending } of shortestFirst) {
    const moves = [...way, ...alg, ...ending];
    if (reached(applyMoves(start, moves))) return { moves };
  }
  return null;
}

export function betterRun(step: { colour: Face | null; name: StepName; alg: string; start: string }): Run {
  const alg = parseMoves(step.alg);
  const { colour, name, start } = step;
  const fit = colour === null ? null : fitted({ colour, name, start }, alg);
  if (fit) return { start, moves: fit.moves };
  const tilt = colour === null ? [] : tiltToTop(scrambleToFacelets(""), OPPOSITE[colour]);
  return { start: [...tilt, ...invertMoves(alg)].join(" "), moves: alg };
}

export function crossRun(colour: Face, start: string): Run | null {
  const state = stateAfter(start);
  if (state === null) return null;
  const tilt = tiltToTop(state, OPPOSITE[colour]);
  const cross = shortestCross(applyMoves(state, tilt));
  return cross.length === 0 ? null : { start, moves: [...tilt, ...cross] };
}

type Gaps = AnalysisRecord["gaps"];

const gapAt = (at: number, gaps: Gaps = []) => gaps.find(({ from, to }) => at >= from && at <= to);

export const firstTurnSeen = (step: StepRecord, gaps?: Gaps) => isSeen(step.first, gaps);

export function startOf(step: StepRecord, line: Timeline): number {
  const first = line.moves.find(({ done }) => done >= step.first);
  return first ? Math.max(step.start, first.done - first.quick - 1) : step.start;
}

export function stepAt(steps: readonly StepRecord[], at: number): number {
  const index = steps.findIndex((step) => at <= step.end);
  return index < 0 ? steps.length - 1 : index;
}

const LAST_LAYER: readonly StepName[] = ["oll", "pll"];
const FIRST_LAYERS: readonly StepName[] = ["cross", "pair 1", "pair 2", "pair 3", "pair 4"];

export function stepsLeft({ outcome, steps }: Pick<AnalysisRecord, "outcome" | "steps">): StepName[] {
  const last = steps.at(-1)?.name;
  if (outcome !== "partial" || last === undefined) return [];
  const partOf: Partial<Record<StepName, StepName[]>> = { edges: ["oll", "pll"], corners: ["pll"] };
  const order = [...FIRST_LAYERS, ...LAST_LAYER];
  return partOf[last] ?? order.slice(order.indexOf(last) + 1);
}
