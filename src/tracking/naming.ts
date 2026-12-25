import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, MOVES, applyMoves, parseMoves, recentre, type Face, type Move } from "../cube/moves";
import type { Reading } from "./readings";
import { tidyTurns, type FaceTurn } from "./search";

export interface NamedMove {
  move: Move;
  at: number;
  sure: boolean;
}

export interface Camera {
  matrix: number[];
  side: 0 | 1;
  role: number[];
}

export const CAMERA: Camera = {
  matrix: [-0.9942, -0.0091, -0.1068, -0.1065, 0.1954, 0.9749, 0.012, 0.9807, -0.1952],
  side: 0,
  role: [0.638, 0.214, 0.113, 0.064, 0.135, 0.36],
};

const WEIGHT = 0.3;
const CHANGE_COST = 12;
const TOLERANCE = 25;
const PREFERRED = 6;
const NEAR = 150;
const SAME_TURN = 100;
const WOBBLE_FRAMES = 6;
const JOIN = 250;
const DOUBT = 600;
const SLICE = 600;
const CHEAP = 0.5;
const LOOK = 300;
const MARGIN = 3;
const REFIT_LIMIT = 40;
const INLIER = 35;
const MIN_POSE = 0.5;

const SOLVED = scrambleToFacelets("");
const CENTRE: Record<Face, number> = { U: 4, R: 13, F: 22, D: 31, L: 40, B: 49 };
const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const SUFFIX = ["", "", "2", "'"] as const;
const ROTATIONS = MOVES.filter((m) => "xyz".includes(m[0]!));

const MADE_OF: Record<string, [Face, 1 | -1][]> = {
  r: [["L", 1]],
  l: [["R", 1]],
  u: [["D", 1]],
  d: [["U", 1]],
  f: [["B", 1]],
  b: [["F", 1]],
  M: [
    ["R", 1],
    ["L", -1],
  ],
  E: [
    ["U", 1],
    ["D", -1],
  ],
  S: [
    ["F", -1],
    ["B", 1],
  ],
  x: [],
  y: [],
  z: [],
};

const centresOf = (facelets: string) => FACE_ORDER.map((face) => facelets[CENTRE[face]]!).join("");
const faceMove = (face: Face, quarters: number) => `${face}${SUFFIX[quarters]}` as Move;
const inverse = (move: Move) =>
  (move.endsWith("2") ? move : move.endsWith("'") ? move.slice(0, -1) : `${move}'`) as Move;
const quartersOf = (move: Move) => (move.endsWith("2") ? 2 : move.endsWith("'") ? 3 : 1);

export function turnsOfMove(held: string, move: Move): { face: Face; quarters: 1 | 2 | 3 }[] {
  const quarters = quartersOf(move);
  const layer = move[0]!;
  return (MADE_OF[layer] ?? [[layer as Face, 1]]).map(([where, sign]) => ({
    face: held[CENTRE[where]] as Face,
    quarters: (sign === 1 ? quarters : 4 - quarters) as 1 | 2 | 3,
  }));
}

export function moveOfTurn(held: string, turn: { face: Face; quarters: 1 | 2 | 3 }): Move {
  return faceMove(FACE_ORDER.find((face) => held[CENTRE[face]] === turn.face)!, turn.quarters);
}

const HOLDS: Move[][] = (() => {
  const found = new Map<string, Move[]>([[centresOf(SOLVED), []]]);
  for (const sequence of found.values()) {
    for (const move of ROTATIONS) {
      const key = centresOf(applyMoves(SOLVED, [...sequence, move]));
      if (!found.has(key)) found.set(key, [...sequence, move]);
    }
  }
  return [...found.values()];
})();
const HOLD_CENTRES = HOLDS.map((sequence) => centresOf(applyMoves(SOLVED, sequence)));
const HOLD_INDEX = new Map(HOLD_CENTRES.map((centres, h) => [centres, h]));
const holdOf = (held: string) => HOLD_INDEX.get(centresOf(held))!;
const holdAfter = (hold: number, moves: readonly Move[]) => holdOf(applyMoves(applyMoves(SOLVED, HOLDS[hold]!), moves));

const ROTATE_ONE = HOLDS.map((_, from) => ROTATIONS.map((move) => holdAfter(from, [move])));
const ROTATE: Move[][][] = HOLDS.map((_, from) =>
  HOLDS.map((_, to) => {
    if (from === to) return [];
    const one = ROTATIONS.findIndex((_, m) => ROTATE_ONE[from]![m] === to);
    if (one >= 0) return [ROTATIONS[one]!];
    for (let a = 0; a < ROTATIONS.length; a++) {
      const b = ROTATIONS.findIndex((_, m) => ROTATE_ONE[ROTATE_ONE[from]![a]!]![m] === to);
      if (b >= 0) return [ROTATIONS[a]!, ROTATIONS[b]!];
    }
    throw new Error("a hold no two rotations reach");
  }),
);

type Matrix = number[];

const NORMALS = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
];

const HOLD_MATRIX: Matrix[] = HOLD_CENTRES.map((centres) => {
  const m = Array.from({ length: 9 }, () => 0);
  for (let k = 0; k < 6; k++) {
    const colour = FACE_ORDER.indexOf(centres[k] as Face);
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) m[3 * i + j]! += (NORMALS[k]![i]! * NORMALS[colour]![j]!) / 2;
  }
  return m;
});

const multiply = (a: Matrix, b: Matrix): Matrix =>
  a.map((_, i) => {
    const [r, c] = [Math.floor(i / 3), i % 3];
    return a[3 * r]! * b[c]! + a[3 * r + 1]! * b[3 + c]! + a[3 * r + 2]! * b[6 + c]!;
  });
const transpose = (a: Matrix): Matrix => a.map((_, i) => a[3 * (i % 3) + Math.floor(i / 3)]!);
const angle = (a: Matrix, b: Matrix) => {
  const trace = a.reduce((sum, v, i) => sum + v * b[i]!, 0);
  return (Math.acos(Math.min(1, Math.max(-1, (trace - 1) / 2))) * 180) / Math.PI;
};

const DIST = HOLD_MATRIX.map((a) => HOLD_MATRIX.map((b) => angle(a, b)));
const CHANGE = DIST.map((row) => row.map((degrees) => (CHANGE_COST * degrees) / 90));

function nearestRotation(m: Matrix): Matrix {
  const s = (i: number, j: number) => m[3 * j + i]!;
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = [
    s(0, 0),
    s(0, 1),
    s(0, 2),
    s(1, 0),
    s(1, 1),
    s(1, 2),
    s(2, 0),
    s(2, 1),
    s(2, 2),
  ];
  const n = [
    [xx + yy + zz, yz - zy, zx - xz, xy - yx],
    [yz - zy, xx - yy - zz, xy + yx, zx + xz],
    [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
    [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
  ];
  const shift = Math.sqrt(n.flat().reduce((sum, v) => sum + v * v, 0)) + 1;
  for (let i = 0; i < 4; i++) n[i]![i]! += shift;
  let q = n.reduce((best, row) => (Math.hypot(...row) > Math.hypot(...best) ? row : best));
  for (let round = 0; round < 64; round++) {
    const next = n.map((row) => row.reduce((sum, v, j) => sum + v * q[j]!, 0));
    const length = Math.hypot(...next);
    q = next.map((v) => v / length);
  }
  const [w, x, y, z] = q as [number, number, number, number];
  return [
    1 - 2 * (y * y + z * z),
    2 * (x * y - w * z),
    2 * (x * z + w * y),
    2 * (x * y + w * z),
    1 - 2 * (x * x + z * z),
    2 * (y * z - w * x),
    2 * (x * z - w * y),
    2 * (y * z + w * x),
    1 - 2 * (x * x + y * y),
  ];
}

function rodrigues([x, y, z]: number[], t: number): Matrix {
  const [c, s] = [Math.cos(t), Math.sin(t)];
  const C = 1 - c;
  return [
    c + x! * x! * C,
    x! * y! * C - z! * s,
    x! * z! * C + y! * s,
    y! * x! * C + z! * s,
    c + y! * y! * C,
    y! * z! * C - x! * s,
    z! * x! * C - y! * s,
    z! * y! * C + x! * s,
    c + z! * z! * C,
  ];
}

function rotationBetween(a: Matrix, b: Matrix, share: number): Matrix {
  const d = multiply(b, transpose(a));
  const theta = Math.acos(Math.min(1, Math.max(-1, (d[0]! + d[4]! + d[8]! - 1) / 2)));
  if (theta < 1e-6 || share <= 0) return a;
  let axis: number[];
  if (Math.PI - theta < 1e-6) {
    const k = [0, 1, 2].reduce((best, i) => (d[4 * i]! > d[4 * best]! ? i : best), 0);
    const vk = Math.sqrt((d[4 * k]! + 1) / 2);
    axis = [0, 1, 2].map((j) => (j === k ? vk : d[3 * k + j]! / (2 * vk)));
  } else {
    const s = 2 * Math.sin(theta);
    axis = [(d[7]! - d[5]!) / s, (d[2]! - d[6]!) / s, (d[3]! - d[1]!) / s];
  }
  return multiply(rodrigues(axis, Math.min(share, 1) * theta), a);
}

export function heldPose(camera: Camera, held: string, next = held, share = 0): Float32Array {
  const m = multiply(camera.matrix, rotationBetween(HOLD_MATRIX[holdOf(held)]!, HOLD_MATRIX[holdOf(next)]!, share));
  return Float32Array.from(camera.side === 0 ? m : transpose(m));
}

function observedPose(reading: Reading, side: 0 | 1): Matrix | null {
  const pose = Array.from(reading.pose);
  if (Math.hypot(...pose) < MIN_POSE) return null;
  return nearestRotation(side === 0 ? pose : transpose(pose));
}

function evidence(readings: readonly Reading[], camera: Camera, usePose = true): Float64Array {
  const e = new Float64Array(readings.length * 24);
  const predicted = HOLD_MATRIX.map((m) => multiply(camera.matrix, m));
  const seen = camera.role.map(Math.log);
  const unseen = camera.role.map((r) => Math.log(1 - r));
  const colours = HOLD_CENTRES.map((centres) => [...centres].map((c) => FACE_ORDER.indexOf(c as Face)));
  readings.forEach((reading, i) => {
    const pose = usePose ? observedPose(reading, camera.side) : null;
    for (let h = 0; h < 24; h++) {
      let score = 0;
      for (let k = 0; k < 6; k++) {
        const q = Math.min(0.98, Math.max(0.02, reading.present[colours[h]![k]!]!));
        score += q * seen[k]! + (1 - q) * unseen[k]!;
      }
      if (pose) {
        const off = angle(predicted[h]!, pose) / TOLERANCE;
        score += Math.log(0.7 * Math.exp(-(off * off) / 2) + 0.3 / 24);
      }
      e[i * 24 + h] = WEIGHT * score;
    }
  });
  return e;
}

function viterbi(e: Float64Array, first: readonly number[], cheap?: Uint8Array): number[] {
  const n = e.length / 24;
  if (n === 0) return [];
  const back = new Int8Array(n * 24);
  let score = first.map((v, h) => v + e[h]!);
  for (let i = 1; i < n; i++) {
    score = HOLDS.map((_, to) => {
      let best = -Infinity;
      for (let from = 0; from < 24; from++) {
        const v = score[from]! - CHANGE[from]![to]! * (cheap?.[i] ? CHEAP : 1);
        if (v > best) {
          best = v;
          back[i * 24 + to] = from;
        }
      }
      return best + e[i * 24 + to]!;
    });
  }
  const path = [score.indexOf(Math.max(...score))];
  for (let i = n - 1; i > 0; i--) path.push(back[i * 24 + path.at(-1)!]!);
  return path.reverse();
}

function fitCamera(readings: readonly Reading[], path: readonly number[], side: 0 | 1, least = 10): Matrix | null {
  const each: Matrix[] = [];
  readings.forEach((reading, i) => {
    const pose = observedPose(reading, side);
    if (pose) each.push(multiply(pose, transpose(HOLD_MATRIX[path[i]!]!)));
  });
  if (each.length < least) return null;
  const median = each[0]!.map((_, k) => {
    const values = each.map((m) => m[k]!).sort((a, b) => a - b);
    return values[Math.floor(values.length / 2)]!;
  });
  let camera = nearestRotation(median);
  for (let round = 0; round < 5; round++) {
    const near = each.filter((m) => angle(camera, m) < INLIER);
    if (near.length < least) break;
    camera = nearestRotation(camera.map((_, k) => near.reduce((sum, m) => sum + m[k]!, 0) / near.length));
  }
  return camera;
}

const FREE_START = HOLDS.map((_, h) => (h === 0 ? PREFERRED : 0));

function learnedRole(readings: readonly Reading[], path: readonly number[]): number[] {
  return FACE_ORDER.map((_, k) => {
    const share =
      readings.reduce((sum, r, i) => sum + r.present[FACE_ORDER.indexOf(HOLD_CENTRES[path[i]!]![k] as Face)]!, 0) /
      Math.max(readings.length, 1);
    return Math.min(0.97, Math.max(0.03, share));
  });
}

export function learnCamera(
  readings: readonly Reading[],
  turns: readonly FaceTurn[],
  moves: readonly Move[],
  startHold: readonly Move[] = [],
): Camera {
  const found = tidyTurns([...turns].sort((a, b) => a.at - b.at));
  let held = applyMoves(SOLVED, startHold);
  let next = 0;
  const timed: { at: number; hold: number }[] = [];
  const waiting: number[] = [];
  for (const move of moves) {
    const made = turnsOfMove(held, move);
    held = applyMoves(held, [move]);
    if (made.length === 0) {
      waiting.push(holdOf(held));
      continue;
    }
    const at = found[Math.min(next, found.length - 1)]?.at ?? readings.at(-1)?.at ?? 0;
    next += made.length;
    timed.push(...waiting.map((hold) => ({ at: at - NEAR, hold })), { at, hold: holdOf(held) });
    waiting.length = 0;
  }
  const start = holdAfter(0, startHold);
  let i = 0;
  let hold = start;
  const path = readings.map((reading) => {
    while (i < timed.length && timed[i]!.at <= reading.at) hold = timed[i++]!.hold;
    return hold;
  });
  let best: { near: number; camera: Camera } | null = null;
  for (const side of [0, 1] as const) {
    const matrix = fitCamera(readings, path, side);
    if (matrix === null) continue;
    const predicted = HOLD_MATRIX.map((m) => multiply(matrix, m));
    const near = readings.filter((r, k) => {
      const pose = observedPose(r, side);
      return pose !== null && angle(predicted[path[k]!]!, pose) < INLIER;
    }).length;
    if (best === null || near > best.near) best = { near, camera: { matrix, side, role: learnedRole(readings, path) } };
  }
  return best?.camera ?? CAMERA;
}

export type HeldCamera = { ok: true; camera: Camera } | { ok: false; why: "short" | "moving" | "turned" };

const LEAST_HELD = 30;
const STILL = 0.8;

export function cameraFromHold(readings: readonly Reading[], side: 0 | 1): HeldCamera {
  const posed = readings.filter((r) => observedPose(r, side) !== null);
  const path = posed.map(() => 0);
  const matrix = posed.length < LEAST_HELD ? null : fitCamera(posed, path, side, LEAST_HELD);
  if (matrix === null) return { ok: false, why: "short" };
  const predicted = multiply(matrix, HOLD_MATRIX[0]!);
  const near = posed.filter((r) => angle(predicted, observedPose(r, side)!) < INLIER).length;
  if (near < STILL * posed.length) return { ok: false, why: "moving" };
  const seen = (face: Face) => posed.reduce((sum, r) => sum + r.present[FACE_ORDER.indexOf(face)]!, 0) / posed.length;
  if (seen("U") < 0.5 || seen("F") >= seen("B")) return { ok: false, why: "turned" };
  return { ok: true, camera: { matrix, side, role: learnedRole(posed, path) } };
}

interface Change {
  from: number;
  to: number;
  at: number;
  end: number;
}

interface Event {
  at: number;
  turns: number[];
  before: number;
  after: number;
  moves: NamedMove[];
}

export function nameMoves(
  turns: readonly FaceTurn[],
  readings: readonly Reading[],
  options: {
    startHold?: readonly Move[];
    algorithms?: readonly string[];
    camera?: Camera;
    uses?: ReadonlySet<string>;
  } = {},
): NamedMove[] {
  const camera = options.camera ?? CAMERA;
  const used = (move: Move | null) =>
    move !== null && (!options.uses || !"udfblrMES".includes(move[0]!) || options.uses.has(move[0]!));
  const startHold = options.startHold ? holdAfter(0, options.startHold) : 0;
  const first = options.startHold ? HOLDS.map((_, h) => (h === startHold ? 0 : -Infinity)) : FREE_START;
  const sorted = [...turns].sort((a, b) => a.at - b.at);
  const frame = readings.length > 1 ? (readings.at(-1)!.at - readings[0]!.at) / (readings.length - 1) : 0;
  const sameTurn = Math.max(SAME_TURN, WOBBLE_FRAMES * frame);
  const cheap = new Uint8Array(readings.length);
  const quick: FaceTurn[] = [];
  for (const turn of sorted) {
    let k = quick.length - 1;
    while (k >= 0 && quick[k]!.face === OPPOSITE[turn.face]) k--;
    const last = quick[k];
    if (last?.face !== turn.face || turn.at - last.at > sameTurn) quick.push({ ...turn });
    else if ((last.quarters + turn.quarters) % 4 === 0) quick.splice(k, 1);
    else quick[k] = { ...last, quarters: ((last.quarters + turn.quarters) % 4) as 1 | 2 | 3 };
  }
  const spans = quick.flatMap((t) =>
    quick
      .filter(
        (u) =>
          u.face === OPPOSITE[t.face] &&
          u.at >= t.at &&
          u.at - t.at <= SLICE &&
          (t.quarters + u.quarters) % 4 === 0 &&
          !quick.some((v) => v.at > t.at && v.at < u.at && v.face !== t.face && v.face !== u.face),
      )
      .map((u) => [t.at - NEAR, u.at + NEAR, t.face, u.face] as const),
  );
  const inSlice = (at: number, face?: Face) =>
    spans.some(([from, to, a, b]) => at >= from && at <= to && face !== a && face !== b);
  readings.forEach((r, i) => {
    if (inSlice(r.at)) cheap[i] = 1;
  });
  let e = evidence(readings, camera);
  let path = viterbi(e, first, cheap);
  for (let round = 0; round < 2; round++) {
    const matrix = fitCamera(readings, path, camera.side);
    if (matrix === null || angle(matrix, camera.matrix) >= REFIT_LIMIT) break;
    e = evidence(readings, { ...camera, matrix });
    path = viterbi(e, first, cheap);
  }

  const changes: Change[] = [];
  let was = startHold;
  path.forEach((hold, i) => {
    if (hold === was) return;
    const last = changes.at(-1);
    if (last && readings[i]!.at - readings[last.end]!.at <= NEAR) {
      last.to = hold;
      last.end = i;
    } else changes.push({ from: was, to: hold, at: readings[i]!.at, end: i });
    was = hold;
  });

  const explained = new Map<string, Move | null>();
  const explain = (from: number, to: number, made: readonly FaceTurn[]): Move | null => {
    const key = `${from} ${to} ${made.map((t) => faceMove(t.face, t.quarters)).join(" ")}`;
    if (!explained.has(key)) {
      const target = applyMoves(
        applyMoves(
          SOLVED,
          made.map((t) => faceMove(t.face, t.quarters)),
        ),
        HOLDS[to]!,
      );
      const held = applyMoves(SOLVED, HOLDS[from]!);
      explained.set(key, MOVES.find((m) => applyMoves(held, [m]) === target) ?? null);
    }
    return explained.get(key)!;
  };

  for (let i = 0; i < changes.length; i++) {
    let last = i;
    while (last + 1 < changes.length && changes[last + 1]!.at - readings[changes[last]!.end]!.at <= JOIN) last++;
    for (let j = last; j > i; j--) {
      const [from, to] = [changes[i]!.from, changes[j]!.to];
      const inside = quick.filter((t) => t.at >= changes[i]!.at - NEAR && t.at <= changes[j]!.at + NEAR);
      if (from === to || inside.length !== 1 || !used(explain(from, to, inside))) continue;
      changes.splice(i, j - i + 1, { from, to, at: changes[i]!.at, end: changes[j]!.end });
      break;
    }
  }

  const merged: FaceTurn[] = [];
  for (const turn of sorted) {
    let k = merged.length - 1;
    while (k >= 0 && merged[k]!.face === OPPOSITE[turn.face]) k--;
    const last = merged[k];
    const quarters = last ? (last.quarters + turn.quarters) % 4 : 0;
    const gap = last ? turn.at - last.at : Infinity;
    const across = changes.some(
      (c) =>
        last &&
        !inSlice(c.at, turn.face) &&
        c.at >= last.at - NEAR &&
        c.at <= turn.at + NEAR &&
        used(explain(c.from, c.to, [turn])),
    );
    const joins =
      last?.face === turn.face &&
      (gap <= sameTurn || !across) &&
      (gap <= sameTurn || (last.quarters === turn.quarters && turn.quarters !== 2 && gap <= JOIN));
    if (joins && quarters === 0) merged.splice(k, 1);
    else if (joins) merged[k] = { ...last, quarters: quarters as 1 | 2 | 3 };
    else merged.push({ ...turn });
  }

  const frameAt = (at: number) => {
    const i = readings.findIndex((r) => r.at >= at);
    return i < 0 ? readings.length : i;
  };
  const evidenceFor = (from: number, holdThere: number, a: number, b: number) => {
    let sum = 0;
    for (let i = from; i < readings.length && readings[i]!.at <= readings[from]!.at + LOOK; i++) {
      if (path[i] !== holdThere) break;
      sum += e[i * 24 + a]! - e[i * 24 + b]!;
    }
    return sum;
  };
  const turnSure = (turn: FaceTurn, hold: number) => {
    const i = frameAt(turn.at);
    const others = HOLDS.map((_, h) => h).filter((h) => h !== hold && explain(hold, h, [turn]) !== null);
    return others.every((h) => evidenceFor(i, hold, hold, h) >= MARGIN);
  };
  const changeSure = (change: Change) => evidenceFor(change.end, change.to, change.to, change.from) >= MARGIN;

  const claimed = new Set<number>();
  const planned: Planned[] = [];
  for (const change of changes) {
    const away = (i: number) => Math.max(0, change.at - merged[i]!.at, merged[i]!.at - readings[change.end]!.at);
    const within = (window: number) =>
      merged
        .map((_, i) => i)
        .filter((i) => !claimed.has(i) && away(i) <= window)
        .sort((a, b) => away(a) - away(b));
    const pairs = (near: number[]) =>
      near.flatMap((i) =>
        near
          .filter((j) => j > i && merged[j]!.face === OPPOSITE[merged[i]!.face] && !crossed(merged, i, j))
          .map((j) => [i, j]),
      );
    const slow = pairs(within(SLICE)).filter(([i]) => merged[i!]!.at >= change.at - NEAR);
    const tries = [...pairs(within(NEAR)), ...slow, ...within(NEAR).map((i) => [i])];
    const found = tries
      .map((group) => ({
        group,
        move: explain(
          change.from,
          change.to,
          group.map((i) => merged[i]!),
        ),
      }))
      .find(({ move }) => used(move));
    if (found) {
      found.group.forEach((i) => claimed.add(i));
      const at = Math.min(...found.group.map((i) => merged[i]!.at));
      planned.push({ at, turns: found.group.sort((a, b) => a - b), change, move: found.move });
    } else planned.push({ at: change.at, turns: [], change, move: null });
  }
  merged.forEach((turn, i) => {
    if (!claimed.has(i)) planned.push({ at: turn.at, turns: [i], change: null, move: null });
  });
  planned.sort((a, b) => a.at - b.at);
  const kept = planned;

  let hold = startHold;
  let events: Event[] = kept.map(({ at, turns: group, change, move }) => {
    const before = hold;
    const moves: NamedMove[] = [];
    if (change && move && hold === change.from) {
      moves.push({ move, at, sure: changeSure(change) });
      hold = change.to;
    } else {
      for (const i of group) {
        const turn = merged[i]!;
        const position = FACE_ORDER[HOLD_CENTRES[hold]!.indexOf(turn.face)]!;
        moves.push({ move: faceMove(position, turn.quarters), at: turn.at, sure: turnSure(turn, hold) });
      }
      if (change && change.to !== hold) {
        const sure = changeSure(change);
        for (const rotation of ROTATE[hold]![change.to]!) moves.push({ move: rotation, at: change.at, sure });
        hold = change.to;
      }
    }
    return { at, turns: group, before, after: hold, moves };
  });

  if (options.algorithms?.length) events = withAlgorithms(events, merged, options.algorithms, readings, path, e);
  const named = events.flatMap((event) => event.moves);
  named.forEach((move, i) => {
    const next = named[i + 1];
    if (next && next.at - move.at <= DOUBT && next.move === inverse(move.move)) {
      named[i] = { ...move, sure: false };
      named[i + 1] = { ...next, sure: false };
    }
  });
  const inOrder = [...turns].sort((a, b) => a.at - b.at);
  const made = recentre(
    applyMoves(
      SOLVED,
      inOrder.map((t) => faceMove(t.face, t.quarters)),
    ),
  );
  const start = applyMoves(SOLVED, HOLDS[startHold]!);
  if (
    recentre(
      applyMoves(
        start,
        named.map((m) => m.move),
      ),
    ) === made
  )
    return named;
  return inOrder.map((t) => ({
    move: faceMove(FACE_ORDER[HOLD_CENTRES[startHold]!.indexOf(t.face)]!, t.quarters),
    at: t.at,
    sure: false,
  }));
}

function crossed(merged: readonly FaceTurn[], i: number, j: number): boolean {
  const [from, to] = [Math.min(merged[i]!.at, merged[j]!.at), Math.max(merged[i]!.at, merged[j]!.at)];
  const axis = [merged[i]!.face, merged[j]!.face];
  return merged.some((t, k) => k !== i && k !== j && t.at >= from && t.at <= to && !axis.includes(t.face));
}

interface Planned {
  at: number;
  turns: number[];
  change: Change | null;
  move: Move | null;
}

interface Algorithm {
  moves: Move[];
  from: number;
  parts: number[];
  key: string;
  holds: number[];
}

const keyOf = (turns: readonly { face: Face; quarters: number }[]) =>
  tidyTurns(turns.map((t, i) => ({ face: t.face, quarters: t.quarters as 1 | 2 | 3, at: i })))
    .map((t) => `${t.face}${t.quarters}`)
    .join(" ");

function expand(moves: Move[], from: number): Algorithm {
  let held = applyMoves(SOLVED, HOLDS[from]!);
  const turns: { face: Face; quarters: number }[] = [];
  const parts: number[] = [];
  const holds: number[] = [];
  for (const move of moves) {
    const made = turnsOfMove(held, move);
    turns.push(...made);
    parts.push(made.length);
    held = applyMoves(held, [move]);
    holds.push(holdOf(held));
  }
  return { moves, from, parts, key: keyOf(turns), holds };
}

function withAlgorithms(
  events: Event[],
  merged: readonly FaceTurn[],
  texts: readonly string[],
  readings: readonly Reading[],
  path: readonly number[],
  e: Float64Array,
): Event[] {
  const known = texts.flatMap((text) => {
    try {
      const moves = parseMoves(text);
      return HOLDS.map((_, from) => expand(moves, from)).filter((a) => a.parts.some((n) => n > 0));
    } catch {
      return [];
    }
  });
  const alive = events.flatMap((event) => event.turns);
  const observed = new Map<string, string>();
  const observedKey = (s: number, k: number) => {
    const key = `${s} ${k}`;
    if (!observed.has(key)) observed.set(key, keyOf(alive.slice(s, s + k).map((i) => merged[i]!)));
    return observed.get(key)!;
  };
  const eventOf = (turn: number) => events.findIndex((event) => event.turns.includes(turn));

  let s = 0;
  while (s < alive.length) {
    let used = 1;
    for (const algorithm of known) {
      const k = algorithm.parts.reduce((sum, n) => sum + n, 0);
      if (s + k > alive.length || observedKey(s, k) !== algorithm.key) continue;
      const segment = new Set(alive.slice(s, s + k));
      let begin = eventOf(alive[s]!);
      let end = eventOf(alive[s + k - 1]!);
      if (begin < 0 || end < 0) continue;
      if (events.slice(begin, end + 1).some((event) => event.turns.some((t) => !segment.has(t)))) continue;
      while (begin > 0 && events[begin - 1]!.turns.length === 0) begin--;
      while (end + 1 < events.length && events[end + 1]!.turns.length === 0) end++;

      const times: number[] = [];
      let next = s;
      algorithm.parts.forEach((n) => {
        times.push(n > 0 ? merged[alive[next]!]!.at : NaN);
        next += n;
      });
      for (let j = times.length - 1; j >= 0; j--)
        if (Number.isNaN(times[j]!) && j + 1 < times.length) times[j] = times[j + 1]! - 1;
      for (let j = 0; j < times.length; j++)
        if (Number.isNaN(times[j]!)) times[j] = j > 0 ? times[j - 1]! + 1 : merged[alive[s]!]!.at - 1;

      const firstAt = merged[alive[s]!]!.at;
      const lastAt = merged[alive[s + k - 1]!]!.at;
      let ours = 0;
      let theirs = 0;
      readings.forEach((reading, i) => {
        if (reading.at < firstAt - LOOK || reading.at > lastAt + LOOK) return;
        const j = times.reduce((last, t, k) => (t <= reading.at ? k : last), -1);
        const implied = j < 0 ? algorithm.from : algorithm.holds[j]!;
        ours += e[i * 24 + path[i]!]!;
        theirs += e[i * 24 + implied]!;
      });
      const before = events[begin]!.before;
      const after = events[end]!.after;
      const named: NamedMove[] = [
        ...ROTATE[before]![algorithm.from]!.map((move) => ({ move, at: times[0]! - 1, sure: false })),
        ...algorithm.moves.map((move, j) => ({ move, at: times[j]!, sure: false })),
      ];
      const ending = algorithm.holds.at(-1)!;
      if (end + 1 < events.length)
        named.push(...ROTATE[ending]![after]!.map((move) => ({ move, at: lastAt + 1, sure: false })));
      const same =
        named.map((m) => m.move).join(" ") ===
        events
          .slice(begin, end + 1)
          .flatMap((event) => event.moves.map((m) => m.move))
          .join(" ");
      if (same || theirs < ours - MARGIN) continue;
      const turnsUsed = events.slice(begin, end + 1).flatMap((event) => event.turns);
      events = [
        ...events.slice(0, begin),
        { at: named[0]!.at, turns: turnsUsed, before, after: end + 1 < events.length ? after : ending, moves: named },
        ...events.slice(end + 1),
      ];
      used = k;
      break;
    }
    s += used;
  }
  return events;
}

export function followHolds(camera: Camera = CAMERA) {
  let score: number[] | null = null;
  let hold = 0;
  const changes: { at: number; to: number }[] = [];
  return {
    push(reading: Reading) {
      const e = evidence([reading], camera);
      const before = score;
      const next = before
        ? HOLDS.map((_, to) => {
            let best = -Infinity;
            for (let from = 0; from < 24; from++) best = Math.max(best, before[from]! - CHANGE[from]![to]!);
            return best + e[to]!;
          })
        : FREE_START.map((v, h) => v + e[h]!);
      const top = Math.max(...next);
      score = next.map((v) => v - top);
      const best = score.indexOf(0);
      if (best !== hold) {
        changes.push({ at: reading.at, to: best });
        hold = best;
      }
    },
    name(turns: readonly FaceTurn[]): Move[] {
      const events = [
        ...changes.map((change) => ({ at: change.at, to: change.to, turn: null })),
        ...turns.map((turn) => ({ at: turn.at, to: -1, turn })),
      ].sort((a, b) => a.at - b.at);
      let current = 0;
      const moves: Move[] = [];
      for (const { to, turn } of events) {
        if (turn) moves.push(faceMove(FACE_ORDER[HOLD_CENTRES[current]!.indexOf(turn.face)]!, turn.quarters));
        else {
          moves.push(...ROTATE[current]![to]!);
          current = to;
        }
      }
      return moves;
    },
  };
}

export function holdMoves(held: string): Move[] {
  return [...HOLDS[holdOf(held)]!];
}

export function nameErrors(named: readonly Move[], key: readonly Move[]): number {
  let row = Array.from({ length: key.length + 1 }, (_, j) => j);
  named.forEach((move, i) => {
    const next = [i + 1];
    key.forEach((want, j) => next.push(Math.min(row[j + 1]! + 1, next[j]! + 1, row[j]! + (move === want ? 0 : 1))));
    row = next;
  });
  return row[key.length]!;
}

export function firstTurn(moves: readonly Move[]): number {
  const i = moves.findIndex((move) => !"xyz".includes(move[0]!));
  return i < 0 ? moves.length : i;
}
