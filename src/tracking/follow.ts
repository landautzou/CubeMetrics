import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, parseMoves, recentre, type Face, type Move } from "../cube/moves";
import type { Reading } from "./readings";
import { SETTINGS, stateScorer, tidyTurns, turnState, type FaceTurn } from "./search";

type Turn = Pick<FaceTurn, "face" | "quarters">;

export interface Slip {
  number: number;
  expected: Move | null;
  did: Move | null;
  fix: Move[] | null;
  next: number;
}

export type ScrambleState =
  { kind: "unsure" } | { kind: "following"; done: number; total: number } | { kind: "wrong"; slip: Slip };

interface Node {
  state: Uint8Array;
  onTrack: boolean;
  done: number;
  back: Turn[];
  slip: { at: number; did: Turn | null } | null;
  around: Int32Array;
}

const QUARTERS = [1, 2, 3] as const;
const TURNS: Turn[] = FACE_ORDER.flatMap((face) => QUARTERS.map((quarters) => ({ face, quarters })));
const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const SUFFIX = { 1: "", 2: "2", 3: "'" } as const;
const TURN_COST = SETTINGS.turnCost;
const LOST_COST = 30;
const MOST_NODES = 12_000;
const LONGEST_FIX = 4;
const FIT_OVER = 1000;

const FAR_AHEAD = 20;
const FAR_AHEAD_FOR = 800;
const HELD_AHEAD = 0.7;
const HELD_FOR = 1500;
const FOLLOW_FLOOR = 3;

const written = ({ face, quarters }: Turn) => `${face}${SUFFIX[quarters]}` as Move;
const turnOf = (move: string): Turn => ({
  face: move[0] as Face,
  quarters: move.endsWith("2") ? 2 : move.endsWith("'") ? 3 : 1,
});
const undone = ({ face, quarters }: Turn): Turn => ({ face, quarters: (4 - quarters) as 1 | 2 | 3 });
const tidied = (turns: readonly Turn[]) => tidyTurns(turns.map((t) => ({ ...t, at: 0 }))).map(written);
const keyOf = (state: Uint8Array) => String.fromCharCode(...state);

interface Fit {
  at: number;
  score: number;
  lead: number;
  weight: number;
}

const mean = (fits: readonly Fit[], of: (fit: Fit) => number) =>
  fits.reduce((sum, f) => sum + of(f), 0) / fits.reduce((sum, f) => sum + f.weight, 0);

function buildGraph(start: string, scramble: readonly Turn[]) {
  const nodes: Node[] = [];
  const index = new Map<string, number>();
  const add = (state: Uint8Array, node: Omit<Node, "state" | "around">): Node => {
    const key = keyOf(state);
    const was = index.get(key);
    if (was !== undefined) return nodes[was]!;
    const id = nodes.length;
    const made = { ...node, state, around: new Int32Array(TURNS.length).fill(-1) };
    nodes.push(made);
    index.set(key, id);
    TURNS.forEach((turn, t) => {
      const other = index.get(keyOf(turnState(state, turn)));
      if (other === undefined) return;
      made.around[t] = other;
      const back = t - turn.quarters + (4 - turn.quarters);
      nodes[other]!.around[back] = id;
    });
    return made;
  };

  const chain: Uint8Array[] = [Uint8Array.from(start, (letter) => FACE_ORDER.indexOf(letter as Face))];
  for (const turn of scramble) chain.push(turnState(chain.at(-1)!, turn));
  const main = chain.map((state, done) => add(state, { onTrack: true, done, back: [], slip: null }));
  scramble.forEach((turn, done) => {
    const partway = (early: Turn) =>
      add(turnState(chain[done]!, early), { onTrack: true, done, back: [undone(early)], slip: null });
    if (turn.quarters === 2) for (const quarters of [1, 3] as const) partway({ face: turn.face, quarters });
    const after = scramble[done + 1];
    if (after?.face === OPPOSITE[turn.face]) partway(after);
  });

  const carryOn = (from: Node, next: number) => {
    let at = from;
    for (const turn of scramble.slice(next)) {
      const back = [undone(turn), ...at.back];
      const made = add(turnState(at.state, turn), { onTrack: false, done: at.done, back, slip: at.slip });
      if (made.back !== back) return;
      at = made;
    }
  };
  const widen = (from: Node) => {
    for (const turn of TURNS) {
      const slip = from.slip ?? { at: from.done, did: turn };
      const back = [undone(turn), ...from.back];
      const made = add(turnState(from.state, turn), { onTrack: false, done: from.done, back, slip });
      if (made.back === back && !from.slip)
        carryOn(made, turn.face === scramble[from.done]?.face ? from.done + 1 : from.done);
    }
  };
  main.forEach((from, done) => {
    const after = scramble[done + 1];
    if (!after) return;
    const back = [undone(after)];
    const made = add(turnState(from.state, after), { onTrack: false, done, back, slip: { at: done, did: null } });
    if (made.back === back) carryOn(made, done + 2);
  });
  main.forEach(widen);
  return { nodes, widen };
}

export function followScramble(scramble: string, start = recentre(scrambleToFacelets(""))) {
  const expected = parseMoves(scramble);
  const turns = expected.map(turnOf);
  const { nodes, widen } = buildGraph(start, turns);
  const scorer = stateScorer();
  let scores = new Float64Array(MOST_NODES).fill(-Infinity);
  let next = new Float64Array(MOST_NODES).fill(-Infinity);
  scores[0] = 0;
  let best = 0;
  let bestSince = 0;
  let farSince: number | null = null;
  let fits: Fit[] = [];
  let state: ScrambleState = { kind: "unsure" };

  const slipOf = ({ slip, back }: Node): Slip => {
    const { at, did } = slip!;
    const target = turns[at];
    const ahead = target && (did === null || did.face === target.face);
    const fix = tidied(ahead ? [...back, target] : back);
    return {
      number: at + 1,
      expected: expected[at] ?? null,
      did: did && written(did),
      fix: fix.length <= LONGEST_FIX ? fix : null,
      next: at + (ahead ? 1 : 0),
    };
  };

  const push = (reading: Reading): ScrambleState => {
    const { score, weight } = scorer(reading);
    const lost = scores[best]! - LOST_COST;
    let top = 0;
    let onTrack = -Infinity;
    let onTrackTotal = -Infinity;
    nodes.forEach((node, n) => {
      let from = scores[n]!;
      for (const other of node.around) if (other >= 0) from = Math.max(from, scores[other]! - TURN_COST);
      if (node.onTrack) from = Math.max(from, lost);
      const seen = from === -Infinity ? from : score(node.state);
      const total = from + seen;
      next[n] = total;
      if (total > next[top]!) top = n;
      if (!node.onTrack) return;
      onTrack = Math.max(onTrack, seen);
      onTrackTotal = Math.max(onTrackTotal, total);
    });
    [scores, next] = [next, scores];
    if (top !== best) bestSince = reading.at;
    best = top;
    const node = nodes[best]!;
    if (!node.onTrack && node.around.includes(-1) && nodes.length + TURNS.length <= MOST_NODES) widen(node);

    const seen = score(node.state);
    fits = fits.filter((f) => f.at > reading.at - FIT_OVER);
    fits.push({ at: reading.at, score: seen, lead: seen - onTrack, weight });
    const fit = mean(fits, (f) => f.score);
    farSince = !node.onTrack && scores[best]! - onTrackTotal >= FAR_AHEAD ? (farSince ?? reading.at) : null;
    const farAhead = farSince !== null && reading.at - farSince >= FAR_AHEAD_FOR;
    const held = !node.onTrack && reading.at - bestSince >= HELD_FOR && mean(fits, (f) => f.lead) >= HELD_AHEAD;
    if (fit < FOLLOW_FLOOR) state = { kind: "unsure" };
    else if (farAhead || held) state = { kind: "wrong", slip: slipOf(node) };
    else if (node.onTrack) state = { kind: "following", done: node.done, total: turns.length };
    return state;
  };
  return { push };
}
