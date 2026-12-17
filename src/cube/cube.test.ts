import { scrambleToFacelets } from "./cube";

// Facelets are 54 letters in URFDLB order (9 per face, read row by row as
// the face appears in the standard net). Each letter names the face whose
// center colour that sticker has. Expected values below were worked out by hand.

describe("scrambleToFacelets", () => {
  it("turns the right face clockwise for R", () => {
    expect(scrambleToFacelets("R")).toBe(
      "UUFUUFUUF" + "RRRRRRRRR" + "FFDFFDFFD" + "DDBDDBDDB" + "LLLLLLLLL" + "UBBUBBUBB",
    );
  });

  it.each([
    ["U", "UUUUUUUUU" + "BBBRRRRRR" + "RRRFFFFFF" + "DDDDDDDDD" + "FFFLLLLLL" + "LLLBBBBBB"],
    ["F", "UUUUUULLL" + "URRURRURR" + "FFFFFFFFF" + "RRRDDDDDD" + "LLDLLDLLD" + "BBBBBBBBB"],
    ["D", "UUUUUUUUU" + "RRRRRRFFF" + "FFFFFFLLL" + "DDDDDDDDD" + "LLLLLLBBB" + "BBBBBBRRR"],
    ["L", "BUUBUUBUU" + "RRRRRRRRR" + "UFFUFFUFF" + "FDDFDDFDD" + "LLLLLLLLL" + "BBDBBDBBD"],
    ["B", "RRRUUUUUU" + "RRDRRDRRD" + "FFFFFFFFF" + "DDDDDDLLL" + "ULLULLULL" + "BBBBBBBBB"],
  ])("turns %s clockwise", (move, expected) => {
    expect(scrambleToFacelets(move)).toBe(expected);
  });

  it.each([
    ["R'", "UUBUUBUUB" + "RRRRRRRRR" + "FFUFFUFFU" + "DDFDDFDDF" + "LLLLLLLLL" + "DBBDBBDBB"],
    ["R2", "UUDUUDUUD" + "RRRRRRRRR" + "FFBFFBFFB" + "DDUDDUDDU" + "LLLLLLLLL" + "FBBFBBFBB"],
  ])("handles the %s modifier", (move, expected) => {
    expect(scrambleToFacelets(move)).toBe(expected);
  });

  it.each(["Q", "R3", "Rw", "x", "R''", "r"])("rejects %s instead of guessing", (move) => {
    expect(() => scrambleToFacelets(`R ${move} U`)).toThrow(/not a 3x3 face turn/);
  });
});
