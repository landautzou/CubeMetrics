export type Face = "U" | "R" | "F" | "D" | "L" | "B";

export type Layer = Face | "M" | "E" | "S" | "u" | "r" | "f" | "d" | "l" | "b" | "x" | "y" | "z";

export type Move = Layer | `${Layer}2` | `${Layer}'`;

type Vec = readonly [number, number, number];

export const FACE_ORDER: readonly Face[] = ["U", "R", "F", "D", "L", "B"];

const FACES: Record<Face, { normal: Vec; at: (r: number, c: number) => Vec }> = {
  U: { normal: [0, 1, 0], at: (r, c) => [c - 1, 1, r - 1] },
  R: { normal: [1, 0, 0], at: (r, c) => [1, 1 - r, 1 - c] },
  F: { normal: [0, 0, 1], at: (r, c) => [c - 1, 1 - r, 1] },
  D: { normal: [0, -1, 0], at: (r, c) => [c - 1, -1, 1 - r] },
  L: { normal: [-1, 0, 0], at: (r, c) => [-1, 1 - r, c - 1] },
  B: { normal: [0, 0, -1], at: (r, c) => [1 - c, 1 - r, -1] },
};

const LAYERS: Record<Layer, { face: Face; depths: readonly number[] }> = {
  U: { face: "U", depths: [1] },
  R: { face: "R", depths: [1] },
  F: { face: "F", depths: [1] },
  D: { face: "D", depths: [1] },
  L: { face: "L", depths: [1] },
  B: { face: "B", depths: [1] },
  M: { face: "L", depths: [0] },
  E: { face: "D", depths: [0] },
  S: { face: "F", depths: [0] },
  u: { face: "U", depths: [0, 1] },
  r: { face: "R", depths: [0, 1] },
  f: { face: "F", depths: [0, 1] },
  d: { face: "D", depths: [0, 1] },
  l: { face: "L", depths: [0, 1] },
  b: { face: "B", depths: [0, 1] },
  x: { face: "R", depths: [-1, 0, 1] },
  y: { face: "U", depths: [-1, 0, 1] },
  z: { face: "F", depths: [-1, 0, 1] },
};

export const MOVES: readonly Move[] = (Object.keys(LAYERS) as Layer[]).flatMap((layer): Move[] => [
  layer,
  `${layer}2`,
  `${layer}'`,
]);

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function quarterClockwise(axis: Vec, v: Vec): Vec {
  const k: Vec = [axis[1] * v[2] - axis[2] * v[1], axis[2] * v[0] - axis[0] * v[2], axis[0] * v[1] - axis[1] * v[0]];
  const d = dot(axis, v);
  return [-k[0] + axis[0] * d, -k[1] + axis[1] * d, -k[2] + axis[2] * d];
}

const key = (pos: Vec, normal: Vec) => `${pos.join(",")}|${normal.join(",")}`;

const PLACES = FACE_ORDER.flatMap((face) => {
  const { normal, at } = FACES[face];
  return Array.from({ length: 9 }, (_, i) => ({ pos: at(Math.floor(i / 3), i % 3), normal }));
});

const INDEX = new Map(PLACES.map((p, i) => [key(p.pos, p.normal), i]));

const CUBIES = new Map<string, number[]>();
PLACES.forEach((p, i) => CUBIES.set(p.pos.join(","), [...(CUBIES.get(p.pos.join(",")) ?? []), i]));
export const PIECES: readonly (readonly number[])[] = [...CUBIES.values()].filter((group) => group.length > 1);

export const pieceName = (faces: string) => FACE_ORDER.filter((face) => faces.includes(face)).join("");

function quarterSources(layer: Layer): Uint8Array {
  const { face, depths } = LAYERS[layer];
  const axis = FACES[face].normal;
  const sources = Uint8Array.from(PLACES, (_, i) => i);
  PLACES.forEach((p, i) => {
    if (!depths.includes(dot(p.pos, axis))) return;
    sources[INDEX.get(key(quarterClockwise(axis, p.pos), quarterClockwise(axis, p.normal)))!] = i;
  });
  return sources;
}

const compose = (first: Uint8Array, then: Uint8Array) => then.map((i) => first[i]!);

const SOURCES = new Map<Move, Uint8Array>(
  (Object.keys(LAYERS) as Layer[]).flatMap((layer) => {
    const quarter = quarterSources(layer);
    const half = compose(quarter, quarter);
    return [
      [layer, quarter],
      [`${layer}2`, half],
      [`${layer}'`, compose(half, quarter)],
    ] as [Move, Uint8Array][];
  }),
);

export function stickerSources(move: Move): Uint8Array {
  return SOURCES.get(move)!;
}

export function parseMoves(text: string): Move[] {
  return text
    .replace(/[’‘`′´ʼ]/g, "'")
    .replace(/[()]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      const match = /^(?:([URFDLB])w|([URFDLBMESurfdlbxyz]))(2'?|')?$/.exec(token);
      if (!match) throw new Error(`"${token}" is not a 3x3 move`);
      const layer = (match[1]?.toLowerCase() ?? match[2]) as Layer;
      const amount = match[3]?.startsWith("2") ? "2" : (match[3] ?? "");
      return `${layer}${amount}` as Move;
    });
}

export function invertMoves(moves: readonly Move[]): Move[] {
  return [...moves]
    .reverse()
    .map((m) => (m.endsWith("2") ? m : m.endsWith("'") ? (m.slice(0, -1) as Move) : (`${m}'` as Move)));
}

export function applyMoves(facelets: string, moves: readonly Move[]): string {
  let stickers = facelets;
  for (const move of moves) {
    const sources = stickerSources(move);
    let next = "";
    for (let i = 0; i < 54; i++) next += stickers[sources[i]!];
    stickers = next;
  }
  return stickers;
}

const HOLDS: readonly Move[][] = ["", "x", "x2", "x'", "z", "z'"].flatMap((tilt) =>
  ["", "y", "y2", "y'"].map((turn) => parseMoves(`${tilt} ${turn}`)),
);

const CENTRES = [4, 13, 22, 31, 40, 49];

export function recentre(facelets: string): string {
  for (const hold of HOLDS) {
    const held = applyMoves(facelets, hold);
    if (CENTRES.every((c, i) => held[c] === FACE_ORDER[i])) return held;
  }
  throw new Error("the centres do not form a cube");
}
