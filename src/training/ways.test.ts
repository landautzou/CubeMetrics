import type { AnalysisRecord } from "../storage/solveStore";
import { CASES, caseFor } from "./cases";
import { betterBecause, firstWrong, ownWay, regrips, sameWay, solves, tidy, wayOf, waysIn } from "./ways";

const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
const V_ROTATING = "R' U R' U' y R' F' R2 U' R' U R' F R F";
const V_PLAIN = "R' U R U' R' f' U' R U2 R' U' R U' R' f R";

describe("the way a case is solved", () => {
  it("is the same whatever the names of the turns, the side it starts from and the lining up", () => {
    expect(sameWay("r U R'", "L x U R'")).toBe(true);
    expect(sameWay("M2 U M2", "R2 L2 x2 U R2 L2 x2")).toBe(true);
    expect(sameWay("U2 R U R' U", "R U R'")).toBe(true);
    expect(sameWay("R U R'", "F U F'")).toBe(true);
    expect(sameWay("R L U", "L R U")).toBe(true);
    expect(sameWay("R U R'", "R U' R'")).toBe(false);
    expect(sameWay(V_ROTATING, V_PLAIN)).toBe(false);
  });

  it("solves its own case, and no other", () => {
    for (const one of CASES) expect([one.key, solves(one, one.moves)]).toEqual([one.key, true]);
    expect(solves(caseFor("PLL V")!, V_PLAIN)).toBe(true);
    expect(solves(caseFor("PLL T")!, V_PLAIN)).toBe(false);
    expect(solves(caseFor("PLL T")!, `${T} R`)).toBe(false);
  });

  it("leaves out the turns that only line the top up", () => {
    expect(wayOf("y U' R U R' U2".split(" "))).toBe("R U R'");
    expect(wayOf(["U", "y"])).toBe("");
  });

  it("is written without the turns that undo each other", () => {
    expect(tidy("R x' x U U' R F2 F' M2 M2".split(" "))).toEqual(["R2", "F"]);
    expect(tidy("R r U u'".split(" "))).toEqual(["R", "r", "U", "u'"]);
    expect(wayOf("x x' U R U R' y y'".split(" "))).toBe("R U R'");
  });

  const record = (moves: string, hold: string[] = [], key = "PLL V"): AnalysisRecord => {
    const made = moves.split(" ").map((move, i) => ({ move, at: 100 * (i + 1) }));
    const end = made.at(-1)!.at;
    return {
      id: 1,
      solveStart: 0,
      inspectionStart: null,
      ms: end,
      penalty: "OK",
      videoStart: null,
      outcome: "full",
      colour: "D",
      hold,
      reason: null,
      read: null,
      moves: made,
      steps: [{ name: "pll", start: 0, first: 100, end, case: key, whole: null }],
    };
  };

  it("is read from a solve only if it really solves the case, seen in full with the right side up", () => {
    expect(waysIn(record(`U ${V_PLAIN} U'`))).toEqual([{ key: "PLL V", moves: V_PLAIN }]);
    expect(waysIn(record(V_PLAIN, [], "PLL T"))).toEqual([]);
    expect(waysIn(record(V_PLAIN, ["x2"]))).toEqual([]);
    expect(waysIn({ ...record(V_PLAIN), gaps: [{ from: 200, to: 300 }] })).toEqual([]);
  });

  it("becomes the user's own once done twice, and goes back when the listed one is done twice", () => {
    const one = caseFor("PLL V")!;
    expect(ownWay(one, [V_PLAIN])).toBeNull();
    expect(ownWay(one, [V_PLAIN, one.moves, V_PLAIN])).toBe(V_PLAIN);
    expect(ownWay(one, [V_PLAIN, V_PLAIN, one.moves, one.moves])).toBeNull();
  });

  it("is shown in its shortest writing", () => {
    const longer = V_PLAIN.replace("f'", "z' B'");
    expect(sameWay(V_PLAIN, longer)).toBe(true);
    expect(ownWay(caseFor("PLL V")!, [V_PLAIN, longer])).toBe(V_PLAIN);
    expect(ownWay(caseFor("PLL V")!, [longer, V_PLAIN])).toBe(V_PLAIN);
  });
});

describe("a suggested way", () => {
  it("says why it is better", () => {
    expect(betterBecause(V_PLAIN, V_ROTATING)).toBe("no rotation, fewer regrips");
    expect(betterBecause("R U R'", "R U R' U R U'")).toBe("3 turns fewer");
  });

  it("is not given when the user's own is as good, or better in one way", () => {
    expect(betterBecause(V_ROTATING, V_PLAIN)).toBeNull();
    expect(betterBecause(T, T)).toBeNull();
  });

  it("counts a regrip when a wrist would have to turn too far", () => {
    expect(regrips(T.split(" "))).toBe(0);
    expect(regrips("R' U R' U R' U".split(" "))).toBe(2);
  });
});

describe("the first wrong turn", () => {
  it("is found whatever side the try starts from", () => {
    expect(firstWrong("U R U R' U' R' F R U'".split(" "), T)).toBe(7);
    expect(firstWrong("F U F' U' F' L F2 U F'".split(" "), T)).toBe(7);
  });

  it("is none when the try only stopped early", () => {
    expect(firstWrong("R U R' U'".split(" "), T)).toBeNull();
  });
});
