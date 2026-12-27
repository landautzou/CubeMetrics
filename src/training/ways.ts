import type { MovesFor } from "../analysis/stepCost";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, type Face, type Move } from "../cube/moves";
import type { AnalysisRecord, CaseKey } from "../storage/solveStore";
import { turnsOfMove } from "../tracking/naming";
import { stepReached } from "../tracking/steps";
import { STEP, caseFor, solvedBy, type TrainingCase } from "./cases";
import type { Ways } from "./progress";

const SOLVED = scrambleToFacelets("");
const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const AXIS: Record<Face, "UD" | "RL" | "FB"> = { U: "UD", D: "UD", R: "RL", L: "RL", F: "FB", B: "FB" };
const TOP_CENTRE = 4;
const U_TURNS = ["", "U", "U2", "U'"];
const SPINS = ["", "y", "y2", "y'"];
const ENOUGH = 2;
const FEWER_TURNS = 3;

export const isRotation = (move: string) => /^[xyz]/.test(move);

interface Block {
  axis: "UD" | "RL" | "FB";
  quarters: Partial<Record<Face, number>>;
  move: number;
}

function blocksOf(moves: readonly Move[], spin: string): Block[] {
  let held = applyMoves(SOLVED, parseMoves(spin));
  const blocks: Block[] = [];
  moves.forEach((move, i) => {
    for (const { face, quarters } of turnsOfMove(held, move)) {
      const last = blocks.at(-1);
      const block = last?.axis === AXIS[face] ? last : { axis: AXIS[face], quarters: {}, move: i };
      if (block !== last) blocks.push(block);
      block.quarters[face] = ((block.quarters[face] ?? 0) + quarters) % 4;
      if (Object.values(block.quarters).every((q) => q === 0)) blocks.pop();
    }
    held = applyMoves(held, [move]);
  });
  return blocks;
}

const written = ({ axis, quarters }: Block) =>
  Array.from(axis, (face) => `${face}${quarters[face as Face] ?? 0}`).join("");
const onlyTop = ({ axis, quarters }: Block) => axis === "UD" && !quarters.D;

function keyOf(moves: readonly Move[]): string {
  const from = (spin: string) => {
    const blocks = blocksOf(moves, spin);
    while (blocks[0] && onlyTop(blocks[0])) blocks.shift();
    while (blocks.length > 0 && onlyTop(blocks.at(-1)!)) blocks.pop();
    return blocks.map(written).join(" ");
  };
  return SPINS.map(from).sort()[0]!;
}

export const sameWay = (a: string, b: string) => keyOf(parseMoves(a)) === keyOf(parseMoves(b));

export function solves(one: TrainingCase, moves: string): boolean {
  const reached = stepReached("D", [STEP[one.set]]);
  const ends = one.set === "PLL" ? U_TURNS : [""];
  return SPINS.some((spin) =>
    U_TURNS.some((before) =>
      ends.some((after) => reached(applyMoves(one.facelets, parseMoves(`${spin} ${before} ${moves} ${after}`)))),
    ),
  );
}

const lineUp = (move: string) => /^[Uy]/.test(move);
const TURN_ENDS = ["", "", "2", "'"];
const quartersOf = (move: string) => (move.includes("2") ? 2 : move.endsWith("'") ? 3 : 1);

export function tidy(moves: readonly string[]): string[] {
  const kept: string[] = [];
  for (const move of moves) {
    const last = kept.at(-1);
    if (last === undefined || last[0] !== move[0]) {
      kept.push(move);
      continue;
    }
    kept.pop();
    const quarters = (quartersOf(last) + quartersOf(move)) % 4;
    if (quarters !== 0) kept.push(move[0]! + TURN_ENDS[quarters]!);
  }
  return kept;
}

export function wayOf(made: readonly string[]): string {
  const moves = tidy(made);
  const kept = moves.flatMap((move, i) => (lineUp(move) ? [] : [i]));
  return moves.slice(kept[0] ?? moves.length, (kept.at(-1) ?? 0) + 1).join(" ");
}

export interface Done {
  key: CaseKey;
  moves: string;
}

export function waysIn(record: AnalysisRecord, only: CaseKey | null = null): Done[] {
  if (record.colour === null) return [];
  const top = OPPOSITE[record.colour];
  return record.steps.flatMap((step, i) => {
    const one = step.case === null || (only !== null && step.case !== only) ? null : caseFor(step.case);
    if (!one || record.gaps?.some((gap) => gap.from < step.end && gap.to > step.start)) return [];
    const from = i === 0 ? -1 : record.steps[i - 1]!.end;
    const before = record.moves.filter(({ at }) => at <= from).map(({ move }) => move);
    const held = applyMoves(SOLVED, [...record.hold, ...before] as Move[]);
    const moves = wayOf(record.moves.filter(({ at }) => at > from && at <= step.end).map(({ move }) => move));
    return held[TOP_CENTRE] === top && moves !== "" && solves(one, moves) ? [{ key: one.key, moves }] : [];
  });
}

export function ownWay(one: TrainingCase, done: readonly string[]): string | null {
  const newest = [...done].reverse();
  const alike = newest.map((way) => newest.filter((other) => sameWay(way, other)));
  const settled = alike.find((ways) => ways.length >= ENOUGH);
  if (settled === undefined || sameWay(settled[0]!, one.moves)) return null;
  return settled.reduce((best, way) => (way.split(" ").length < best.split(" ").length ? way : best));
}

const LATEST = 12;

export function doneFor(key: CaseKey, history: readonly AnalysisRecord[], tries: Ways): string[] {
  const inTries = tries[key] ?? [];
  const inSolves: { moves: string; after: number }[] = [];
  for (let i = history.length - 1; i >= 0 && inSolves.length < LATEST; i--) {
    const record = history[i]!;
    inSolves.unshift(...waysIn(record, key).map(({ moves }) => ({ moves, after: record.id })));
  }
  return [...inSolves, ...inTries].sort((a, b) => a.after - b.after).map(({ moves }) => moves);
}

export interface Way {
  one: TrainingCase;
  own: boolean;
  suggested: { moves: string; because: string } | null;
}

export function wayFor(one: TrainingCase, done: readonly string[]): Way {
  const own = ownWay(one, done);
  if (own === null) return { one, own: false, suggested: null };
  const because = betterBecause(one.moves, own);
  return { one: solvedBy(one, own), own: true, suggested: because === null ? null : { moves: one.moves, because } };
}

export function movesNeeded(
  history: readonly AnalysisRecord[],
  tries: Ways,
  algorithms: ReadonlyMap<CaseKey, string> | null,
): MovesFor {
  const known = new Map<CaseKey, string | null>();
  return (key) => {
    if (!known.has(key)) {
      const one = caseFor(key);
      known.set(key, one ? wayFor(one, doneFor(key, history, tries)).one.moves : (algorithms?.get(key) ?? null));
    }
    return known.get(key)!;
  };
}

const WRIST: Record<string, ["left" | "right", 1 | -1]> = {
  R: ["right", 1],
  r: ["right", 1],
  L: ["left", 1],
  l: ["left", 1],
};
const LOWEST = -1;
const HIGHEST = 2;

export function regrips(moves: readonly string[]): number {
  const at = { left: 0, right: 0 };
  let count = 0;
  for (const move of moves) {
    if (isRotation(move)) at.left = at.right = 0;
    const [hand, way] = WRIST[move[0]!] ?? [null, 1];
    if (hand === null) continue;
    const turns = move.endsWith("2") ? [2, -2] : [move.endsWith("'") ? -way : way];
    const reach = turns.map((turn) => at[hand] + turn).find((to) => to >= LOWEST && to <= HIGHEST);
    if (reach === undefined) count++;
    at[hand] = reach ?? turns[0]!;
  }
  return count;
}

const some = (count: number, what: string) => `${count} ${what}${count === 1 ? "" : "s"} fewer`;

export function betterBecause(listed: string, own: string): string | null {
  const [theirs, mine] = [listed, own].map((text) => {
    const moves = text.split(" ");
    return {
      rotations: moves.filter(isRotation).length,
      regrips: regrips(moves),
      turns: moves.filter((move) => !isRotation(move)).length,
    };
  }) as [Record<"rotations" | "regrips" | "turns", number>, Record<"rotations" | "regrips" | "turns", number>];
  if (theirs.rotations > mine.rotations || theirs.regrips > mine.regrips) return null;
  const rotations = mine.rotations - theirs.rotations;
  const fewerRegrips = mine.regrips - theirs.regrips;
  const turns = mine.turns - theirs.turns;
  if (rotations === 0 && fewerRegrips === 0 && turns < FEWER_TURNS) return null;
  return [
    rotations > 0 && (theirs.rotations === 0 ? "no rotation" : some(rotations, "rotation")),
    fewerRegrips > 0 && "fewer regrips",
    turns >= FEWER_TURNS && some(turns, "turn"),
  ]
    .filter(Boolean)
    .join(", ");
}

export function slipIn(made: readonly string[], expected: readonly string[]): number | null {
  const slips = expected.map((moves) => firstWrong(made, moves) ?? Infinity);
  const latest = Math.max(...slips);
  return latest === Infinity ? null : latest;
}

export function firstWrong(made: readonly string[], expected: string): number | null {
  const wanted = parseMoves(expected);
  const off = SPINS.map((spin) => {
    const mine = blocksOf(made as Move[], "");
    const theirs = blocksOf(wanted, spin);
    while (mine[0] && onlyTop(mine[0])) mine.shift();
    while (theirs[0] && onlyTop(theirs[0])) theirs.shift();
    const at = mine.findIndex((block, i) => !theirs[i] || written(block) !== written(theirs[i]!));
    return at < 0 ? { right: mine.length, move: null } : { right: at, move: mine[at]!.move };
  });
  return off.reduce((best, one) => (one.right > best.right ? one : best)).move;
}
