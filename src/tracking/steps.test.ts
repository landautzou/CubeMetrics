import { cfopSteps } from "./steps";
import { parseMoves, type Move } from "../cube/moves";
import solve3at60 from "../fixtures/readings/solve-3-60.json";

const inverse = (text: string) =>
  parseMoves(text)
    .reverse()
    .map((m) => (m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`))
    .join(" ");

const timed = (moves: readonly Move[], from = 1000, every = 100) =>
  moves.map((move, i) => ({ move, at: from + i * every }));

const shape = (steps: NonNullable<ReturnType<typeof cfopSteps>>["steps"]) =>
  steps.map((s) => [s.name, s.moves.map((m) => m.move).join(" ")]);

describe("cfopSteps", () => {
  it("puts a whole last-layer algorithm in the PLL when everything else was already solved", () => {
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const found = cfopSteps(inverse(tPerm), timed(parseMoves(tPerm)));
    expect(found?.colour).toBe("D");
    expect(shape(found!.steps)).toEqual([
      ["cross", ""],
      ["pair 1", ""],
      ["pair 2", ""],
      ["pair 3", ""],
      ["pair 4", ""],
      ["oll", ""],
      ["pll", tPerm],
    ]);
  });

  it("finds the pair that finishes the first two layers", () => {
    const found = cfopSteps("R U' R'", timed(parseMoves("R U R'")));
    expect(shape(found!.steps)).toEqual([
      ["cross", ""],
      ["pair 1", ""],
      ["pair 2", ""],
      ["pair 3", ""],
      ["pair 4", "R U R'"],
      ["oll", ""],
      ["pll", ""],
    ]);
  });

  it("splits a two-look OLL into its edge step and its corner step", () => {
    const edges = "F R U R' U' F'";
    const corners = "R U R' U R U2 R'";
    const found = cfopSteps(inverse(`${edges} ${corners}`), timed(parseMoves(`${edges} ${corners}`)));
    expect(shape(found!.steps).slice(5)).toEqual([
      ["edges", edges],
      ["oll", corners],
      ["pll", ""],
    ]);
  });

  it("splits a two-look PLL into its corner step and its edge step", () => {
    const corners = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const edges = "R U' R U R U R U' R' U' R2";
    const scramble = inverse(`${corners} U ${edges}`);
    const found = cfopSteps(scramble, timed(parseMoves(`${corners} U ${edges}`)));
    expect(shape(found!.steps).slice(5)).toEqual([
      ["oll", ""],
      ["corners", corners],
      ["pll", `U ${edges}`],
    ]);
  });

  it("keeps a one-look PLL and the last turn of the top layer in one step", () => {
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const found = cfopSteps(inverse(`${tPerm} U'`), timed(parseMoves(`${tPerm} U'`)));
    expect(shape(found!.steps).slice(5)).toEqual([
      ["oll", ""],
      ["pll", `${tPerm} U'`],
    ]);
  });

  it("times the look before each step apart from the turning", () => {
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const found = cfopSteps(inverse(tPerm), timed(parseMoves(tPerm), 2000, 100), { start: 500 });
    const pll = found!.steps.at(-1)!;
    expect([pll.start, pll.first, pll.end]).toEqual([500, 2000, 3300]);
    const cross = found!.steps[0]!;
    expect([cross.start, cross.first, cross.end]).toEqual([500, 500, 500]);
  });

  it("finds the steps of a real corrected solve", () => {
    const found = cfopSteps(solve3at60.scramble, timed(solve3at60.key as Move[]), {
      startHold: parseMoves(solve3at60.startHold),
    });
    expect(found?.colour).toBe("U");
    const steps = shape(found!.steps);
    expect(steps.map(([name]) => name)).toEqual([
      "cross",
      "pair 1",
      "pair 2",
      "pair 3",
      "pair 4",
      "edges",
      "oll",
      "pll",
    ]);
    expect(steps.slice(5)).toEqual([
      ["edges", "F R U R' U' F'"],
      ["oll", "R U2 R2 U' R2 U' R2 U2 R"],
      ["pll", "U2 M2 U' M U2 M' U' M2 U'"],
    ]);
  });

  it("stops at the last step reached when the solve is not finished", () => {
    const tPerm = "R U R' U' R' F R2 U' R' U' R U R' F'";
    const found = cfopSteps(inverse(tPerm), timed(parseMoves(tPerm).slice(0, 5)));
    expect(found!.steps.map((s) => s.name)).toEqual(["cross", "pair 1", "pair 2", "pair 3", "pair 4", "oll"]);
  });
});
