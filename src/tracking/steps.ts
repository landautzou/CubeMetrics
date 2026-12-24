import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, PIECES, applyMoves, recentre, type Face, type Move } from "../cube/moves";

export type StepName = "cross" | "pair 1" | "pair 2" | "pair 3" | "pair 4" | "edges" | "oll" | "corners" | "pll";

export interface TimedMove {
  move: Move;
  at: number;
}

export interface Step {
  name: StepName;
  start: number;
  first: number;
  end: number;
  moves: TimedMove[];
}

export interface Steps {
  colour: Face;
  steps: Step[];
}

interface Goal {
  name: StepName;
  reached: (state: string) => boolean;
  optional: boolean;
}

const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const faceOf = (i: number) => FACE_ORDER[Math.floor(i / 9)]!;
const solved = (state: string, piece: readonly number[]) => piece.every((i) => state[i] === faceOf(i));
const touches = (piece: readonly number[], face: Face) => piece.some((i) => faceOf(i) === face);
const EDGES = PIECES.filter((piece) => piece.length === 2);
const CORNERS = PIECES.filter((piece) => piece.length === 3);

function goals(colour: Face): Goal[] {
  const top = OPPOSITE[colour];
  const base = FACE_ORDER.indexOf(top) * 9;
  const cross = EDGES.filter((edge) => touches(edge, colour));
  const slots = CORNERS.filter((corner) => touches(corner, colour)).map((corner) => [
    corner,
    EDGES.find(
      (edge) =>
        !touches(edge, colour) && !touches(edge, top) && edge.every((i) => corner.some((j) => faceOf(j) === faceOf(i))),
    )!,
  ]);
  const crossDone = (s: string) => cross.every((edge) => solved(s, edge));
  const pairs = (s: string, count: number) =>
    crossDone(s) && slots.filter((slot) => slot.every((piece) => solved(s, piece))).length >= count;
  const facing = (s: string, at: readonly number[]) => pairs(s, 4) && at.every((k) => s[base + k] === top);
  const oriented = (s: string) => facing(s, [0, 1, 2, 3, 4, 5, 6, 7, 8]);
  const lastCorners = CORNERS.filter((corner) => touches(corner, top));
  const lastPieces = PIECES.filter((piece) => touches(piece, top));
  const turned = (s: string, quarters: number) =>
    applyMoves(
      s,
      Array.from({ length: quarters }, () => top as Move),
    );
  const upToTurn = (s: string, pieces: readonly (readonly number[])[]) =>
    [0, 1, 2, 3].some((q) => pieces.every((piece) => solved(turned(s, q), piece)));
  const goal = (name: StepName, reached: (s: string) => boolean, optional = false): Goal => ({
    name,
    reached,
    optional,
  });
  return [
    goal("cross", crossDone),
    goal("pair 1", (s) => pairs(s, 1)),
    goal("pair 2", (s) => pairs(s, 2)),
    goal("pair 3", (s) => pairs(s, 3)),
    goal("pair 4", (s) => pairs(s, 4)),
    goal("edges", (s) => facing(s, [1, 3, 5, 7]), true),
    goal("oll", oriented),
    goal("corners", (s) => oriented(s) && upToTurn(s, lastCorners) && !upToTurn(s, lastPieces), true),
    goal("pll", (s) => PIECES.every((piece) => solved(s, piece))),
  ];
}

export function stepReached(colour: Face, names: readonly StepName[]): (state: string) => boolean {
  const wanted = goals(colour).filter((goal) => names.includes(goal.name));
  return (state) => {
    const centred = recentre(state);
    return wanted.some((goal) => goal.reached(centred));
  };
}

function reach(states: readonly string[], list: readonly Goal[]): { name: StepName; at: number }[] {
  const firstFrom = (goal: Goal, from: number) => {
    for (let k = from; k < states.length; k++) if (goal.reached(states[k]!)) return k;
    return -1;
  };
  const found: { name: StepName; at: number }[] = [];
  let from = 0;
  for (let g = 0; g < list.length; g++) {
    const goal = list[g]!;
    const at = firstFrom(goal, from);
    if (goal.optional) {
      const next = list[g + 1] ? firstFrom(list[g + 1]!, from) : -1;
      if (at > from && (next < 0 || at < next)) {
        found.push({ name: goal.name, at });
        from = at;
      }
      continue;
    }
    if (at < 0) break;
    found.push({ name: goal.name, at });
    from = at;
  }
  return found;
}

export function cfopSteps(
  scramble: string,
  moves: readonly TimedMove[],
  options: { startHold?: readonly Move[]; start?: number } = {},
): Steps | null {
  let state = applyMoves(scrambleToFacelets(scramble), options.startHold ?? []);
  const states = [recentre(state)];
  for (const { move } of moves) {
    state = applyMoves(state, [move]);
    states.push(recentre(state));
  }
  const ranked = FACE_ORDER.map((colour) => ({ colour, found: reach(states, goals(colour)) })).sort(
    (a, b) =>
      b.found.length - a.found.length ||
      a.found.reduce((sum, f) => sum + f.at, 0) - b.found.reduce((sum, f) => sum + f.at, 0),
  );
  const best = ranked[0]!;
  if (best.found.length === 0) return null;
  const start = options.start ?? moves[0]?.at ?? 0;
  const timeAt = (k: number) => (k === 0 ? start : moves[k - 1]!.at);
  let from = 0;
  const steps = best.found.map(({ name, at }) => {
    const taken = moves.slice(from, at);
    const step: Step = { name, start: timeAt(from), first: taken[0]?.at ?? timeAt(at), end: timeAt(at), moves: taken };
    from = at;
    return step;
  });
  return { colour: best.colour, steps };
}
