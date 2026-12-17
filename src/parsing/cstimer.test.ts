import { exportCstimer } from "./cstimer";
import type { Solve } from "../stats/stats";
// Session 2 of a real cstimer export, copied byte for byte from the file.
import session2 from "../fixtures/cstimer-session2.txt?raw";

const solves: Solve[] = [
  { ms: 1319, penalty: "+2", scramble: "F D' L' R2 F2 U' B2 D B2 U' B2 U L D2 R' U' B U2 R'", date: 1797484805 },
  { ms: 933, penalty: "OK", scramble: "L D' L2 U L2 B2 R' F' L R2 B2 R2 D' F2 L2 U2 D' F2 D' R2", date: 1797484813 },
  { ms: 897, penalty: "DNF", scramble: "R2 U2 F R2 U2 L2 F' D2 U2 B U2 R D L B2 R D2 U R2 U'", date: 1797484817 },
  { ms: 1318, penalty: "OK", scramble: "R2 B2 U2 B2 R' B2 L' B2 U2 L B2 F L' D' R2 U' F' R D' F D", date: 1797484822 },
  { ms: 1814, penalty: "OK", scramble: "U' R' L' F' L U2 R' U' D' B2 L2 D2 R2 L2 B2 D R2 F L", date: 1797484825 },
];

describe("exportCstimer", () => {
  it("writes solves exactly the way cstimer writes them", () => {
    expect(exportCstimer(solves)).toContain(`{"session1":${session2},`);
  });

  it("describes the one session the way cstimer's sessionData does", () => {
    // count 5, 1 DNF, mean of the four finished solves cut to hundredths, as cstimer's
    // statistics take them: (3310 + 930 + 1310 + 1810) / 4 = 1840,
    // first and last solve dates. sessionData is JSON stored inside a string, as cstimer does.
    expect(exportCstimer(solves)).toBe(
      `{"session1":${session2},"properties":{"sessionData":` +
        `"{\\"1\\":{\\"name\\":1,\\"opt\\":{},\\"rank\\":1,\\"stat\\":[5,1,1840],\\"date\\":[1797484805,1797484825]}}"}}`,
    );
  });

  it("writes each solve's comment where cstimer keeps it", () => {
    const commented = solves.map((s, i) => (i === 0 ? { ...s, comment: "lockup" } : s));
    expect(exportCstimer(commented)).toContain(`[[2000,1319],"${solves[0]!.scramble}","lockup",1797484805]`);
  });

  it("writes an empty session the way cstimer writes its empty sessions", () => {
    expect(exportCstimer([])).toBe(
      `{"session1":[],"properties":{"sessionData":"{\\"1\\":{\\"name\\":1,\\"opt\\":{},\\"rank\\":1}}"}}`,
    );
  });
});
