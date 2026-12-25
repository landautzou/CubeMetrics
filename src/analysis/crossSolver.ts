import { FACE_ORDER, PIECES, stickerSources, type Face, type Move } from "../cube/moves";

const FACE_TURNS = FACE_ORDER.flatMap((face): Move[] => [face, `${face}2`, `${face}'`]);
const AWKWARD: Partial<Record<Face, number>> = { B: 3, F: 1, D: 1 };
const PLACES = 54;
const UNSEEN = 255;

const faceAt = (place: number) => FACE_ORDER[Math.floor(place / 9)]!;
const EDGES = PIECES.filter((piece) => piece.length === 2);
const partnerOf = new Map(EDGES.flatMap(([a, b]) => [[a!, b!] as const, [b!, a!] as const]));
const EDGE_PLACES = [...partnerOf.keys()];
const placeNumber = new Map(EDGE_PLACES.map((place, i) => [place, i]));
const SLOTS = EDGE_PLACES.length;
const CROSS: readonly Face[] = ["F", "R", "B", "L"];
const HOME = CROSS.map((side) => EDGE_PLACES.find((p) => faceAt(p) === "D" && faceAt(partnerOf.get(p)!) === side)!);

const MOVED = FACE_TURNS.map((move) => {
  const sources = stickerSources(move);
  const goesTo = new Uint8Array(PLACES);
  sources.forEach((from, to) => (goesTo[from] = to));
  return EDGE_PLACES.map((place) => placeNumber.get(goesTo[place]!)!);
});

const codeOf = (at: readonly number[]) => at.reduce((code, place) => code * SLOTS + place, 0);
const placesOf = (code: number) => {
  const at = [0, 0, 0, 0];
  for (let i = 3, left = code; i >= 0; i--, left = Math.floor(left / SLOTS)) at[i] = left % SLOTS;
  return at;
};
const turned = (at: readonly number[], turn: number) => at.map((place) => MOVED[turn]![place]!);

let table: Uint8Array | null = null;

function turnsLeft(): Uint8Array {
  if (table) return table;
  const left = new Uint8Array(SLOTS ** 4).fill(UNSEEN);
  let edge = [codeOf(HOME.map((place) => placeNumber.get(place)!))];
  left[edge[0]!] = 0;
  for (let depth = 1; edge.length > 0; depth++) {
    const next: number[] = [];
    for (const code of edge) {
      const at = placesOf(code);
      for (const to of MOVED) {
        const reached = ((to[at[0]!]! * SLOTS + to[at[1]!]!) * SLOTS + to[at[2]!]!) * SLOTS + to[at[3]!]!;
        if (left[reached] !== UNSEEN) continue;
        left[reached] = depth;
        next.push(reached);
      }
    }
    edge = next;
  }
  return (table = left);
}

export function shortestCross(facelets: string): Move[] {
  const centre = new Map(FACE_ORDER.map((face, i) => [face, facelets[i * 9 + 4]!]));
  const start = CROSS.map((side) => {
    const place = EDGE_PLACES.find(
      (p) => facelets[p] === centre.get("D") && facelets[partnerOf.get(p)!] === centre.get(side),
    );
    if (place === undefined) throw new Error("the cube has no such cross edge");
    return placeNumber.get(place)!;
  });
  const left = turnsLeft();
  const best = new Map<number, { cost: number; moves: Move[] }>();
  const from = (at: readonly number[]): { cost: number; moves: Move[] } => {
    const code = codeOf(at);
    const known = best.get(code);
    if (known) return known;
    const togo = left[code]!;
    let found = { cost: togo === 0 ? 0 : Infinity, moves: [] as Move[] };
    FACE_TURNS.forEach((move, turn) => {
      const next = turned(at, turn);
      if (togo === 0 || left[codeOf(next)] !== togo - 1) return;
      const rest = from(next);
      const cost = rest.cost + (AWKWARD[move[0] as Face] ?? 0);
      if (cost < found.cost) found = { cost, moves: [move, ...rest.moves] };
    });
    best.set(code, found);
    return found;
  };
  return from(start).moves;
}

export const crossIsDone = (facelets: string) =>
  HOME.every(
    (place) =>
      facelets[place] === facelets[31] &&
      facelets[partnerOf.get(place)!] === facelets[FACE_ORDER.indexOf(faceAt(partnerOf.get(place)!)) * 9 + 4],
  );
