import { scrambleToFacelets } from "./cube";
import { MOVES, applyMoves, parseMoves, recentre, stickerSources } from "./moves";

const SOLVED = scrambleToFacelets("");

const CHECKED_SOLVES = [
  {
    clip: "WIN_20261218_14_02_23_Pro",
    scramble: "R' D2 L U' R2 U L B L F2 U F2 L2 U' B2 L2 D2 L2 U' R2",
    moves:
      "z' y' U D' L R' U R x' U U U R U2 R' L' U2 L2 U L' U L U' L' R U2 R' y U R U' R' U' L' U L U' L' U L U' L' U L y' U' L' U L U2 L' U L U' F U R U' R' F' R U2 R2 U' R2 U' R2 U2 R U' R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R U2",
  },
  {
    clip: "WIN_20261218_14_04_12_Pro",
    scramble: "D2 L' F' R2 B' D2 L2 F' L2 D2 F' D2 F R F2 U B' R U' L F'",
    moves:
      "z y U' R' U2 x' D2 U F2 y' R U R2 U' R U' R U' R' U y' R' U R U R U R' L' U2 L U2 L' U L U R U2 R' U2 R U2 R' U2 R U' R' U2 F U R U' R' F' U' L U L' U L U2 L' U x R2 F R F' R U2 r' U r U2",
  },
];

describe("moves", () => {
  it("has the 18 face turns, 9 slices, 18 wide moves and 9 rotations", () => {
    expect(MOVES).toHaveLength(54);
    expect(new Set(MOVES).size).toBe(54);
  });

  it.each(["U", "R", "F", "D", "L", "B", "M", "E", "S", "u", "r", "f", "d", "l", "b", "x", "y", "z"])(
    "undoes %s and doubles it",
    (layer) => {
      expect(applyMoves(SOLVED, parseMoves(`${layer} ${layer}'`))).toBe(SOLVED);
      expect(applyMoves(SOLVED, parseMoves(`${layer} ${layer}`))).toBe(applyMoves(SOLVED, parseMoves(`${layer}2`)));
    },
  );

  it.each([
    ["r", "L x"],
    ["M", "R L' x'"],
    ["E", "U D' y'"],
    ["S", "F' B z"],
  ])("%s leaves the cube as %s does", (a, b) => {
    expect(applyMoves(SOLVED, parseMoves(a))).toBe(applyMoves(SOLVED, parseMoves(b)));
  });

  it("agrees with the face turns that scrambles already use", () => {
    const scramble = "R U2 F' D L2 B";
    expect(applyMoves(SOLVED, parseMoves(scramble))).toBe(scrambleToFacelets(scramble));
  });

  it("gives each move a table that moves every sticker somewhere", () => {
    for (const move of MOVES) expect(new Set(stickerSources(move)).size).toBe(54);
  });
});

describe("parseMoves", () => {
  it("reads a scramble as people paste it", () => {
    expect(parseMoves("  R’ U2\n Rw  (M2 F`) ")).toEqual(["R'", "U2", "r", "M2", "F'"]);
  });

  it("reads the acute accent and the modifier apostrophe some keyboards type as a prime", () => {
    expect(parseMoves("R´ Uʼ")).toEqual(["R'", "U'"]);
  });

  it("reads a double turn written with a prime as a double turn", () => {
    expect(parseMoves("R2' u2")).toEqual(["R2", "u2"]);
  });

  it("names the part it cannot read", () => {
    expect(() => parseMoves("R U3 F")).toThrow('"U3" is not a 3x3 move');
  });

  it("reads nothing from an empty string", () => {
    expect(parseMoves("  \n ")).toEqual([]);
  });
});

describe("recentre", () => {
  it("ignores how the cube is held", () => {
    const mixed = scrambleToFacelets("R U F2 D'");
    expect(recentre(applyMoves(mixed, parseMoves("x y2")))).toBe(mixed);
  });

  it.each(CHECKED_SOLVES)("ends the checked moves of $clip solved", ({ scramble, moves }) => {
    expect(recentre(applyMoves(scrambleToFacelets(scramble), parseMoves(moves)))).toBe(SOLVED);
  });
});
