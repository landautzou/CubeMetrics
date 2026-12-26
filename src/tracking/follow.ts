import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, parseMoves, recentre, type Face, type Move } from "../cube/moves";
import type { Reading } from "./readings";
import { SETTINGS, stateNumber, stateScorer, tidyTurns, turnState, type FaceTurn } from "./search";

type Turn = Pick<FaceTurn, "face" | "quarters">;

export interface Slip {
  number: number;
  expected: Move | null;
  did: Move | null;
  fix: Move[];
  next: number;
  made: Move[];
}

export type ScrambleState =
  | { kind: "unsure" }
  | { kind: "following"; done: number; total: number }
  | { kind: "wrong"; slip: Slip }
  | { kind: "lost" };

interface Node {
  id: number;
  key: number;
  state: Uint8Array;
  onTrack: boolean;
  done: number;
  next: number;
  wide: boolean;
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
const KEEP_NODES = 8_000;
const KEEP_FOUND = 4_000;
const ROOM_TO_GROW = 4_000;
const KEEP_WITHIN = 40;
const LOOK_AHEAD = 4;
const WIDEN_WITHIN = 18;
const WIDEN_A_FRAME = 3;
const WIDEN_UNSEEN = 8;
const WIDEN_ROOM = WIDEN_UNSEEN * 19 * (LOOK_AHEAD + 1);
const FIT_OVER = 1000;

const FAR_AHEAD = 20;
const FAR_AHEAD_FOR = 800;
const HELD_AHEAD = 0.7;
const HELD_FOR = 1500;
const FOLLOW_FLOOR = 3;
const LOST_AFTER = 3000;
const LOST_FLOOR = 5;
const IN_VIEW = 1;
const READABLE = 0.85;
const BACK_FOR = 500;
const BACK_FLOOR = 6;
const SURELY_BEGUN = 3;
const SETTLED_FOR = 250;
const WRONG_FLOOR = 5;
const CLEAR_AHEAD = 15;
const FOUND_FLOOR = 7;
const FOUND_FOR = 1000;
const CLASH_OVER = 1500;
const CLASH_SEEN = 0.3;
const CLASH_SURE = 0.7;
const CLASHES = 3;
const FEW_CLASHES = 2;
const FEW_CLASHES_FOR = 3000;

const written = ({ face, quarters }: Turn) => `${face}${SUFFIX[quarters]}` as Move;
const turnOf = (move: string): Turn => ({
  face: move[0] as Face,
  quarters: move.endsWith("2") ? 2 : move.endsWith("'") ? 3 : 1,
});
const undone = ({ face, quarters }: Turn): Turn => ({ face, quarters: (4 - quarters) as 1 | 2 | 3 });
const tidied = (turns: readonly Turn[]) => tidyTurns(turns.map((t) => ({ ...t, at: 0 }))).map(written);

function readable({ present, stickers }: Reading): boolean {
  let sure = 0;
  let count = 0;
  for (let face = 0; face < 6; face++) {
    if (present[face]! < 0.5) continue;
    for (let i = face * 9; i < face * 9 + 9; i++) {
      let most = 0;
      for (let k = i * 7; k < i * 7 + 6; k++) most = Math.max(most, stickers[k]!);
      sure += most;
      count++;
    }
  }
  return count > 0 && sure / count >= READABLE;
}

interface Fit {
  at: number;
  score: number;
  lead: number;
  weight: number;
}

const mean = (fits: readonly Fit[], of: (fit: Fit) => number) =>
  fits.reduce((sum, f) => sum + of(f), 0) / fits.reduce((sum, f) => sum + f.weight, 0);

function clashingStickers(state: Uint8Array, readings: readonly Reading[]): number {
  let clashes = 0;
  for (let i = 0; i < 54; i++) {
    if (i % 9 === 4) continue;
    const sums = [0, 0, 0, 0, 0, 0];
    let seen = 0;
    for (const { present, stickers } of readings) {
      if (present[Math.floor(i / 9)]! < 0.5) continue;
      seen += 1 - stickers[i * 7 + 6]!;
      for (let k = 0; k < 6; k++) sums[k]! += stickers[i * 7 + k]!;
    }
    if (seen < readings.length * CLASH_SEEN) continue;
    const most = Math.max(...sums);
    if (most >= seen * CLASH_SURE && sums.indexOf(most) !== state[i]) clashes++;
  }
  return clashes;
}

function watchFinished() {
  let held: Reading[] = [];
  let since: number | null = null;
  let fewFor = 0;
  let mismatched = false;
  return {
    reset: () => {
      held = [];
      since = null;
      fewFor = 0;
      mismatched = false;
    },
    push: (state: Uint8Array, reading: Reading): boolean => {
      since ??= reading.at;
      const passed = reading.at - (held.at(-1)?.at ?? reading.at);
      held = held.filter((r) => r.at > reading.at - CLASH_OVER);
      held.push(reading);
      if (reading.at - since < CLASH_OVER) return false;
      const clashes = clashingStickers(state, held);
      if (clashes === 0) fewFor = 0;
      else if (clashes >= FEW_CLASHES) fewFor += passed;
      mismatched = clashes >= CLASHES || fewFor >= FEW_CLASHES_FOR || (mismatched && clashes > 0);
      return mismatched;
    },
  };
}

function buildGraph(start: string, scramble: readonly Turn[]) {
  let nodes: Node[] = [];
  const index = new Map<number, number>();
  const add = (state: Uint8Array, node: Omit<Node, "state" | "around" | "wide" | "id" | "key">): Node => {
    const key = stateNumber(state);
    const was = index.get(key);
    if (was !== undefined) return nodes[was]!;
    const id = nodes.length;
    const made = { ...node, id, key, state, wide: false, around: new Int32Array(TURNS.length).fill(-1) };
    nodes.push(made);
    index.set(key, id);
    return made;
  };
  const step = (from: Node, turn: Turn, node: Omit<Node, "state" | "around" | "wide" | "id" | "key">): Node => {
    const to = add(turnState(from.state, turn), node);
    const first = FACE_ORDER.indexOf(turn.face) * 3 - 1;
    from.around[first + turn.quarters] = to.id;
    to.around[first + 4 - turn.quarters] = from.id;
    return to;
  };

  const chain: Uint8Array[] = [Uint8Array.from(start, (letter) => FACE_ORDER.indexOf(letter as Face))];
  for (const turn of scramble) chain.push(turnState(chain.at(-1)!, turn));
  const main = chain.map((state, done) => add(state, { onTrack: true, done, next: done, back: [], slip: null }));
  scramble.forEach((turn, done) => {
    const partway = (early: Turn) =>
      add(turnState(chain[done]!, early), { onTrack: true, done, next: done, back: [undone(early)], slip: null });
    if (turn.quarters === 2) for (const quarters of [1, 3] as const) partway({ face: turn.face, quarters });
    const after = scramble[done + 1];
    if (after?.face === OPPOSITE[turn.face]) partway(after);
  });

  const carryOn = (from: Node, most: number) => {
    let at = from;
    for (const turn of scramble.slice(from.next, from.next + most)) {
      const { done, next, slip } = at;
      const back = [undone(turn), ...at.back];
      const made = step(at, turn, { onTrack: false, done, next: next + 1, back, slip });
      if (made.back !== back) return;
      at = made;
    }
  };
  const widen = (from: Node) => {
    from.wide = true;
    for (const turn of TURNS) {
      const { done, next } = from;
      const slip = from.slip ?? { at: done, did: turn };
      const back = [undone(turn), ...from.back];
      const made = step(from, turn, {
        onTrack: false,
        done,
        next: turn.face === scramble[next]?.face ? next + 1 : next,
        back,
        slip,
      });
      if (made.back === back) carryOn(made, from.slip ? LOOK_AHEAD : scramble.length);
    }
    if (from.slip) carryOn(from, LOOK_AHEAD);
  };
  main.forEach((from, done) => {
    const after = scramble[done + 1];
    if (!after) return;
    const back = [undone(after)];
    const slip = { at: done, did: null };
    const made = step(from, after, { onTrack: false, done, next: done + 2, back, slip });
    if (made.back === back) carryOn(made, scramble.length);
  });
  main.forEach(widen);
  const built = nodes.length;
  const keep = Math.max(KEEP_NODES, built + KEEP_FOUND);

  const forget = (scores: Float64Array, pinned: Node | null): Int32Array => {
    const worth = (n: number) => (nodes[n] === pinned ? Infinity : scores[n]!);
    const kept = nodes
      .map((_, n) => n)
      .slice(built)
      .sort((a, b) => worth(b) - worth(a))
      .slice(0, keep - built);
    const order = [...nodes.keys()].slice(0, built).concat(kept);
    const now = new Int32Array(nodes.length).fill(-1);
    order.forEach((was, n) => (now[was] = n));
    nodes = order.map((was) => nodes[was]!);
    index.clear();
    nodes.forEach((node, n) => {
      node.id = n;
      index.set(node.key, n);
      node.around = node.around.map((other) => (other < 0 ? -1 : now[other]!));
      if (node.around.includes(-1)) node.wide = false;
    });
    return Int32Array.from(order);
  };
  return { all: () => nodes, most: keep + ROOM_TO_GROW, widen, forget };
}

export function followScramble(scramble: string, start = recentre(scrambleToFacelets(""))) {
  const expected = parseMoves(scramble);
  const turns = expected.map(turnOf);
  const graph = buildGraph(start, turns);
  const scorer = stateScorer();
  let scores = new Float64Array(graph.most).fill(-Infinity);
  let next = new Float64Array(graph.most).fill(-Infinity);
  scores[0] = 0;
  let best = 0;
  let bestSince = 0;
  let farSince: number | null = null;
  let fits: Fit[] = [];
  let state: ScrambleState = { kind: "unsure" };
  let furthest = 0;
  let begun = false;
  let slipped: Node | null = null;
  let astray = 0;
  let lastAt: number | null = null;
  const finished = watchFinished();

  const slipOf = ({ slip, back }: Node): Slip => {
    const { at, did } = slip!;
    const target = turns[at];
    const ahead = target && (did === null || did.face === target.face);
    const wrongly = [...back].reverse().map(undone);
    return {
      number: at + 1,
      expected: expected[at] ?? null,
      did: did && written(did),
      fix: tidied(ahead ? [...back, target] : back),
      next: at + (ahead ? 1 : 0),
      made: tidied([...turns.slice(0, at), ...wrongly]),
    };
  };

  const widenAround = (most: number) => {
    const nodes = graph.all();
    const least = scores[best]! - WIDEN_WITHIN;
    const chosen: number[] = [];
    nodes.forEach((node, n) => {
      if (node.wide || node.onTrack || scores[n]! < least) return;
      const place = chosen.findIndex((other) => scores[n]! > scores[other]!);
      chosen.splice(place < 0 ? chosen.length : place, 0, n);
      if (chosen.length > most) chosen.pop();
    });
    for (const node of chosen.map((n) => nodes[n]!)) graph.widen(node);
    if (graph.all().length <= graph.most - WIDEN_ROOM) return;
    const order = graph.forget(scores, slipped);
    const kept = Float64Array.from(order, (n) => scores[n]!);
    best = order.indexOf(best);
    scores.fill(-Infinity).set(kept);
  };

  const push = (reading: Reading): ScrambleState => {
    const nodes = graph.all();
    const { score, weight } = scorer(reading);
    const lost = scores[best]! - LOST_COST;
    const least = scores[best]! - KEEP_WITHIN;
    next.fill(-Infinity);
    for (let n = 0; n < nodes.length; n++) {
      const node = nodes[n]!;
      if (node.onTrack || node === slipped) next[n] = Math.max(next[n]!, lost);
      if (scores[n]! < least) continue;
      next[n] = Math.max(next[n]!, scores[n]!);
      const after = scores[n]! - TURN_COST;
      for (let t = 0; t < TURNS.length; t++) {
        const other = node.around[t]!;
        if (other >= 0 && next[other]! < after) next[other] = after;
      }
    }
    let top = 0;
    let onTrack = -Infinity;
    let onTrackTotal = -Infinity;
    let offTrack = -Infinity;
    for (let n = 0; n < nodes.length; n++) {
      if (next[n] === -Infinity) continue;
      const node = nodes[n]!;
      const seen = score(node.state);
      const total = next[n]! + seen;
      next[n] = total;
      if (total > next[top]!) top = n;
      if (!node.onTrack) {
        offTrack = Math.max(offTrack, seen);
        continue;
      }
      onTrack = Math.max(onTrack, seen);
      onTrackTotal = Math.max(onTrackTotal, total);
    }
    [scores, next] = [next, scores];
    if (top !== best) bestSince = reading.at;
    best = top;
    const node = nodes[best]!;
    if (!node.onTrack || node.done < turns.length) finished.reset();
    const mismatched = node.onTrack && node.done === turns.length && finished.push(node.state, reading);

    const seen = score(node.state);
    fits = fits.filter((f) => f.at > reading.at - FIT_OVER);
    fits.push({ at: reading.at, score: seen, lead: seen - (node.onTrack ? offTrack : onTrack), weight });
    const fit = mean(fits, (f) => f.score);
    const lead = scores[best]! - onTrackTotal;
    farSince = !node.onTrack && lead >= FAR_AHEAD ? (farSince ?? reading.at) : null;
    const farAhead = farSince !== null && reading.at - farSince >= FAR_AHEAD_FOR;
    const held = !node.onTrack && reading.at - bestSince >= HELD_FOR && mean(fits, (f) => f.lead) >= HELD_AHEAD;
    const inView = reading.present.reduce((sum, p) => sum + p, 0) >= IN_VIEW;
    const passed = reading.at - (lastAt ?? reading.at);
    lastAt = reading.at;
    if (fit >= LOST_FLOOR) astray = 0;
    else if (inView && readable(reading)) astray += passed;
    const settled = reading.at - bestSince >= SETTLED_FOR;
    const sure = settled && fit >= BACK_FLOOR && mean(fits, (f) => f.lead) >= HELD_AHEAD;
    if (node.onTrack && fit >= FOLLOW_FLOOR && (sure || node.done >= SURELY_BEGUN)) begun = true;
    if (slipped && !node.onTrack && astray >= LOST_AFTER) state = { kind: "lost" };
    else if (fit < FOLLOW_FLOOR) state = { kind: "unsure" };
    else if (begun && (farAhead || held)) {
      const heldFor = reading.at - bestSince;
      const known = slipped === null || node === slipped || heldFor >= HELD_FOR;
      const clear = known || scores[best]! - scores[slipped!.id]! >= CLEAR_AHEAD;
      const found = state.kind !== "lost" || node === slipped || (fit >= FOUND_FLOOR && heldFor >= FOUND_FOR);
      if (settled && fit >= WRONG_FLOOR && clear && found) {
        state = { kind: "wrong", slip: slipOf(node) };
        slipped = node;
      }
    } else if (node.onTrack && (node.done >= furthest || (fit >= BACK_FLOOR && reading.at - bestSince >= BACK_FOR))) {
      state = mismatched ? { kind: "lost" } : { kind: "following", done: node.done, total: turns.length };
      furthest = node.done;
      slipped = null;
    }
    if (!node.onTrack) widenAround(fit < FOLLOW_FLOOR || !inView ? WIDEN_UNSEEN : WIDEN_A_FRAME);
    return state;
  };
  return { push };
}
