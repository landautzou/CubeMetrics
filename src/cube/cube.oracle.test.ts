import { cube3x3x3 } from "cubing/puzzles";
import type { KPuzzle } from "cubing/kpuzzle";
import { scrambleToFacelets } from "./cube";
import { MOVES, applyMoves } from "./moves";
import realScrambles from "../fixtures/cstimer-scrambles.json";

const EDGES: [string, number[]][] = [
  ["UF", [7, 19]],
  ["UR", [5, 10]],
  ["UB", [1, 46]],
  ["UL", [3, 37]],
  ["DF", [28, 25]],
  ["DR", [32, 16]],
  ["DB", [34, 52]],
  ["DL", [30, 43]],
  ["FR", [23, 12]],
  ["FL", [21, 41]],
  ["BR", [48, 14]],
  ["BL", [50, 39]],
];
const CENTRES: [string, number][] = [
  ["U", 4],
  ["L", 40],
  ["F", 22],
  ["R", 13],
  ["B", 49],
  ["D", 31],
];
const CORNERS: [string, number[]][] = [
  ["UFR", [8, 20, 9]],
  ["URB", [2, 11, 45]],
  ["UBL", [0, 47, 36]],
  ["ULF", [6, 38, 18]],
  ["DRF", [29, 15, 26]],
  ["DFL", [27, 24, 44]],
  ["DLB", [33, 42, 53]],
  ["DBR", [35, 51, 17]],
];

let kpuzzle: KPuzzle;
beforeAll(async () => {
  kpuzzle = await cube3x3x3.kpuzzle();
});

function cubingFacelets(scramble: string): string {
  const data = kpuzzle.defaultPattern().applyAlg(scramble).patternData;
  const out: string[] = Array(54).fill("?");
  const centres = data["CENTERS"]!.pieces;
  CENTRES.forEach(([, facelet], slot) => (out[facelet] = CENTRES[centres[slot]!]![0]));
  for (const [orbit, slots] of [
    ["EDGES", EDGES],
    ["CORNERS", CORNERS],
  ] as const) {
    const n = slots[0]![1].length;
    slots.forEach(([, stickers], slot) => {
      const piece = slots[data[orbit]!.pieces[slot]!]![0];
      const twist = data[orbit]!.orientation[slot]!;
      stickers.forEach((facelet, k) => (out[facelet] = piece[(k + twist) % n]!));
    });
  }
  return out.join("");
}

const SUPERFLIP = "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2";
const SUPERFLIP_FACELETS = "UBULURUFU" + "RURFRBRDR" + "FUFLFRFDF" + "DFDLDRDBD" + "LULBLFLDL" + "BUBRBLBDB";

describe("the cubing.js second opinion", () => {
  it("agrees with hand-worked answers", () => {
    expect(cubingFacelets("R")).toBe("UUFUUFUUF" + "RRRRRRRRR" + "FFDFFDFFD" + "DDBDDBDDB" + "LLLLLLLLL" + "UBBUBBUBB");
    expect(cubingFacelets("F")).toBe("UUUUUULLL" + "URRURRURR" + "FFFFFFFFF" + "RRRDDDDDD" + "LLDLLDLLD" + "BBBBBBBBB");
    expect(cubingFacelets(SUPERFLIP)).toBe(SUPERFLIP_FACELETS);
  });
});

describe("scrambleToFacelets on whole scrambles", () => {
  it("produces the superflip (every edge flipped, worked out by hand)", () => {
    expect(scrambleToFacelets(SUPERFLIP)).toBe(SUPERFLIP_FACELETS);
  });

  it("returns to solved after (R U R' U') x6", () => {
    expect(scrambleToFacelets("R U R' U' ".repeat(6))).toBe(
      "UUUUUUUUU" + "RRRRRRRRR" + "FFFFFFFFF" + "DDDDDDDDD" + "LLLLLLLLL" + "BBBBBBBBB",
    );
  });

  it.each(realScrambles as string[])("matches cubing.js for cstimer scramble %s", (scramble) => {
    expect(scrambleToFacelets(scramble)).toBe(cubingFacelets(scramble));
  });
});

describe("applyMoves against cubing.js", () => {
  it.each(MOVES)("matches cubing.js for %s", (move) => {
    expect(applyMoves(scrambleToFacelets(""), [move])).toBe(cubingFacelets(move));
  });

  it("matches cubing.js for a mix of every kind of move", () => {
    const alg = "x R2 F R F' R U2 r' U r U2 M' E S2 y' d l' b2 z f' u";
    expect(applyMoves(scrambleToFacelets(""), alg.split(" ") as never)).toBe(cubingFacelets(alg));
  });
});
