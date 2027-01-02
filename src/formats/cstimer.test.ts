import { exportCstimer, importCstimer, notYetIn } from "./cstimer";
import type { Solve } from "../stats/stats";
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

describe("importCstimer", () => {
  const file = (sessions: Record<string, unknown>, sessionData: Record<string, unknown> = {}) =>
    JSON.stringify({ ...sessions, properties: { sessionData: JSON.stringify(sessionData) } });
  const one = (code: number, ms: number, date = 1797484805) => [[code, ms], "R U", "", date];

  it("reads back everything the export writes", () => {
    const commented = solves.map((s, i) => (i === 0 ? { ...s, comment: "lockup" } : s));
    expect(importCstimer(exportCstimer(commented))).toEqual({
      solves: commented,
      sessions: [],
      otherPuzzles: 0,
      unreadable: 0,
    });
  });

  it("reads back several sessions, with their names, from the export", () => {
    const mixed = solves.map((s, i) => (i % 2 ? { ...s, session: "One-handed" } : s));
    expect(importCstimer(exportCstimer(mixed))).toEqual({
      solves: mixed,
      sessions: ["Main", "One-handed"],
      otherPuzzles: 0,
      unreadable: 0,
    });
  });

  it("keeps the 3x3 sessions apart, oldest solve first, and leaves other puzzles out", () => {
    const read = importCstimer(
      file(
        { session1: [one(0, 2000, 30)], session2: [one(0, 1000, 10)], session3: [one(0, 500, 20)], session4: [] },
        {
          1: { opt: {} },
          2: { name: "No look", opt: { scrType: "333o" } },
          3: { opt: { scrType: "222so" } },
          4: { opt: { scrType: "444wca" } },
        },
      ),
    );
    expect(read).toMatchObject({
      solves: [
        { date: 10, session: "No look" },
        { date: 30, session: "Session 1" },
      ],
      sessions: ["Session 1", "No look"],
      otherPuzzles: 1,
      unreadable: 0,
    });
  });

  it("keeps the full time of a penalty over two seconds", () => {
    expect(importCstimer(file({ session1: [one(4000, 10_000)] }))).toMatchObject({
      solves: [{ ms: 12_000, penalty: "+2" }],
    });
  });

  it("reads old files, which have no session details, and times split into phases", () => {
    const phases = [[0, 9000, 5000], "R U", "", 1797484805];
    expect(importCstimer(JSON.stringify({ session1: [phases] }))).toMatchObject({ solves: [{ ms: 9000 }] });
  });

  it("counts solves it can't read, and keeps the rest", () => {
    const broken = [
      null,
      [[0, -5], "R", "", 1],
      [[0, "9"], "R", "", 1],
      [[-7, 9], "R", "", 1],
      [[0, 9], 3, "", 1],
      [[0, 9], "R", ""],
    ];
    const read = importCstimer(file({ session1: [...broken, one(0, 1000)] }));
    expect(read).toMatchObject({ solves: [{ ms: 1000 }], unreadable: broken.length });
  });

  it("gives nothing for a file that is not from cstimer", () => {
    for (const text of ["", "hello", "[]", "null", "3", '{"uses":["R"]}']) expect(importCstimer(text)).toBeNull();
  });
});

describe("notYetIn", () => {
  it("drops solves already in the list, even if their penalty or comment was changed since", () => {
    const mine = [{ ...solves[0]!, penalty: "OK" as const, comment: "mine" }, solves[2]!];
    expect(notYetIn(mine, solves)).toEqual([solves[1], solves[3], solves[4]]);
  });

  it("knows a solve whose scramble was edited here by the scramble it had first", () => {
    const edited = { ...solves[0]!, scramble: "R U", firstScramble: solves[0]!.scramble };
    expect(notYetIn([edited], [solves[0]!])).toEqual([]);
  });

  it("drops repeats inside the file too", () => {
    expect(notYetIn([], [solves[0]!, solves[0]!])).toEqual([solves[0]]);
  });
});
