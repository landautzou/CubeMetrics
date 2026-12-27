import { startAnalysis, type AnalysisKit } from "./analyse";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre } from "../cube/moves";
import { CAMERA, heldPose, turnsOfMove } from "../tracking/naming";
import { simulateMoves, simulateReadings, turnsByCentre } from "../tracking/simulate";
import type { Ending } from "../tracking/ending";
import solve3at60 from "../fixtures/readings/solve-3-60.json";
import { packClip, unpackClip, type Reading } from "../tracking/readings";

const SUNE = "R U R' U R U2 R'";
const T_PERM = "R U R' U' R' F R2 U' R' U' R U R' F'";
const SOLUTION = `${SUNE} U ${T_PERM}`;
const SCRAMBLE = parseMoves(SOLUTION)
  .reverse()
  .map((m) => (m.endsWith("2") ? m : m.endsWith("'") ? m.slice(0, -1) : `${m}'`))
  .join(" ");
const KIT: AnalysisKit = { habits: { uses: ["R", "U", "F"], camera: CAMERA }, algorithms: [SUNE, T_PERM] };

function solveReadings(scramble: string, solution: string, until?: number): Reading[] {
  const turns = turnsByCentre(scramble, parseMoves(solution));
  const options = { start: recentre(scrambleToFacelets(scramble)), turns, fps: 30, wrong: 0, hidden: 0, seed: 3 };
  const pose = heldPose(CAMERA, scrambleToFacelets(""));
  return simulateReadings({ ...options, end: until ?? (turns.at(-1)?.at ?? 0) + 1000 }).map((r) => ({ ...r, pose }));
}

function analyse(
  readings: readonly Reading[],
  start: number,
  scramble = SCRAMBLE,
  ending: Ending = "solved",
  kit = KIT,
) {
  const analysis = startAnalysis(scramble, kit);
  for (const reading of readings) analysis.push(reading);
  return analysis.finish(start, ending);
}

describe("startAnalysis", () => {
  it("names the moves of a solve in ms after the timer start, with its steps and cases", () => {
    const result = analyse(solveReadings(SCRAMBLE, SOLUTION), 800);
    if (!result.ok) throw new Error(result.reason);
    expect(result.found.outcome).toBe("full");
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe(SOLUTION);
    expect(result.found.moves[0]!.at).toBeGreaterThanOrEqual(150);
    expect(result.found.moves[0]!.at).toBeLessThanOrEqual(300);
    expect(result.found.colour).toBe("D");
    const last = result.found.steps.slice(-2).map((s) => [s.name, s.case]);
    expect(last).toEqual([
      ["oll", "OLL 27"],
      ["pll", "PLL T"],
    ]);
    expect(result.found.steps.at(-1)!.end).toBe(result.found.moves.at(-1)!.at);
  });

  it("keeps the hold the cube was in before the timer started, so the moves after it land on the right faces", () => {
    const held = applyMoves(scrambleToFacelets(""), parseMoves("x2"));
    const turns = parseMoves(SOLUTION).flatMap((move, j) =>
      turnsOfMove(held, move).map((turn) => ({ ...turn, at: 2000 + j * 250 })),
    );
    const undo = { 1: "'", 2: "2", 3: "" } as const;
    const scramble = [...turns]
      .reverse()
      .map((t) => `${t.face}${undo[t.quarters]}`)
      .join(" ");
    const centres = [4, 13, 22, 31, 40, 49].map((i) => held[i]!);
    const present = ["U", "R", "F", "D", "L", "B"].map((colour) => CAMERA.role[centres.indexOf(colour)]!);
    const readings = simulateReadings({
      start: recentre(scrambleToFacelets(scramble)),
      turns,
      end: turns.at(-1)!.at + 1000,
      fps: 30,
      wrong: 0,
      hidden: 0,
      seed: 3,
      present,
    }).map((r) => ({ ...r, pose: heldPose(CAMERA, held) }));
    const result = analyse(readings, 1500, scramble);
    if (!result.ok) throw new Error(result.reason);
    expect(result.found.hold).toEqual(["x2"]);
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe(SOLUTION);
    expect(result.found.steps.slice(-2).map((s) => s.case)).toEqual(["OLL 27", "PLL T"]);
  });

  it.each(["solved", "+2"] as const)(
    "ends the list at the last turn when the cube is put down turned about: %s",
    (ending) => {
      const made = ending === "+2" ? SOLUTION.slice(0, SOLUTION.lastIndexOf(" ")) : SOLUTION;
      const readings = solveReadings(SCRAMBLE, made, 1000 + 21 * 250 + 3000);
      const lastTurn = 1000 + (made.split(" ").length - 1) * 250;
      const putDown = heldPose(CAMERA, applyMoves(scrambleToFacelets(""), ["z2"]));
      const turned = readings.map((r) => (r.at > lastTurn + 600 ? { ...r, pose: putDown } : r));
      const result = analyse(turned, 800, SCRAMBLE, ending, { ...KIT, algorithms: [] });
      if (!result.ok) throw new Error(result.reason);
      expect(result.found.moves.map((m) => m.move).join(" ")).toBe(made);
      expect(result.found.steps.at(-1)!.case).toBe("PLL T");
    },
  );

  it("leaves out a turn misread while the cube was turned about before the timer started, and keeps the faces right", () => {
    const [, readings] = simulateMoves("F y L' R U R' U'", { pauseMs: 700, fps: 60 });
    const result = analyse(readings, 500 + 2.5 * 700, "", "DNF");
    if (!result.ok) throw new Error(result.reason);
    expect(result.found.hold).toEqual(["y"]);
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe("R U R' U'");
  });

  it("analyses a wrongly scrambled solve from the state the cube was really in", () => {
    const result = analyse(solveReadings(SCRAMBLE, SOLUTION), 800, "R U F2 D' L B2 U' R2");
    if (!result.ok) throw new Error(result.reason);
    expect(scrambleToFacelets(result.found.start!)).toBe(scrambleToFacelets(SCRAMBLE));
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe(SOLUTION);
    expect(result.found.steps.slice(-2).map((s) => s.case)).toEqual(["OLL 27", "PLL T"]);
  });

  it("judges the ending from the cube that was really there when one scramble turn went wrong", () => {
    const listed = SCRAMBLE.replace("U'", "U");
    const made = parseMoves(SOLUTION).slice(0, -1).join(" ");
    const readings = solveReadings(SCRAMBLE, made);
    const analysis = startAnalysis(listed, KIT);
    for (const reading of readings) analysis.push(reading);
    const ending = analysis.ending(readings.at(-1)!.at - 600);
    expect(ending).toBe("+2");
    const result = analysis.finish(800, ending);
    if (!result.ok) throw new Error(result.reason);
    expect(scrambleToFacelets(result.found.start!)).toBe(scrambleToFacelets(SCRAMBLE));
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe(made);
    expect(result.found.steps.at(-1)).toMatchObject({ name: "pll", case: "PLL T" });
  });

  it("lists only the steps seen in full when the start of the solve was covered", () => {
    const clip = unpackClip(solve3at60);
    const readings = clip.readings.map((r) => (r.at < 12_000 ? { ...r, present: new Float32Array(6) } : r));
    const whole = analyse(clip.readings, 1000, clip.scramble);
    const result = analyse(readings, 1000, clip.scramble);
    if (!result.ok || !whole.ok) throw new Error("not analysed");
    const { gaps, steps, moves } = result.found;
    expect(gaps).toHaveLength(1);
    expect(gaps![0]!.from).toBe(0);
    expect(gaps![0]!.to).toBeGreaterThanOrEqual(11_000);
    expect(steps[0]!.start).toBe(gaps![0]!.to);
    expect(moves[0]!.at).toBeGreaterThan(gaps![0]!.to);
    expect(steps.map((s) => [s.name, s.case])).toEqual(
      whole.found.steps.slice(-steps.length).map((s) => [s.name, s.case]),
    );
  }, 120_000);

  it("names the steps that were finished when a solve stops before the PLL, and keeps its moves", () => {
    const made = `${SUNE} U R U R'`;
    const result = analyse(solveReadings(SCRAMBLE, made), 800, SCRAMBLE, "DNF");
    if (!result.ok) throw new Error(result.reason);
    expect(result.found.outcome).toBe("full");
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe(made);
    expect(result.found.steps.at(-1)).toMatchObject({ name: "oll", case: "OLL 27" });
  });

  it("counts the PLL as done when only the last turn is missing", () => {
    const scramble = `U' ${SCRAMBLE}`;
    const result = analyse(solveReadings(scramble, SOLUTION), 800, scramble, "+2");
    if (!result.ok) throw new Error(result.reason);
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe(SOLUTION);
    expect(result.found.steps.at(-1)).toMatchObject({
      name: "pll",
      case: "PLL T",
      end: result.found.moves.at(-1)!.at,
    });
  });

  it("counts the PLL as done when a +2 was lost while the cube was hidden and found again from its end", () => {
    const made = parseMoves(SOLUTION).slice(0, -1);
    const quickly = (i: number) => 1000 + 250 * i - 200 * Math.min(Math.max(i - 2, 0), 6);
    const turns = turnsByCentre(SCRAMBLE, made).map((turn, i) => ({ ...turn, at: quickly(i) }));
    const last = turns.at(-1)!.at;
    const pose = heldPose(CAMERA, scrambleToFacelets(""));
    const start = recentre(scrambleToFacelets(SCRAMBLE));
    const readings = simulateReadings({ start, turns, end: last + 1000, fps: 60, wrong: 0, hidden: 0, seed: 3 }).map(
      (r) => ({ ...r, pose, ...(r.at > 1440 && r.at < 1820 ? { present: new Float32Array(6) } : {}) }),
    );
    const analysis = startAnalysis(SCRAMBLE, KIT);
    for (const reading of readings) analysis.push(reading);
    const ending = analysis.ending(last + 150);
    expect(ending).toBe("unsure");
    const result = analysis.finish(800, ending);
    if (!result.ok) throw new Error(result.reason);
    expect(result.found.moves.map((m) => m.move).join(" ")).toBe(made.join(" "));
    expect(result.found.steps.at(-1)).toMatchObject({ name: "pll", case: "PLL T" });
  }, 60_000);

  const trained = (moves: string, until: number) => {
    const analysis = startAnalysis(SCRAMBLE, KIT, { key: "OLL 27", step: "oll", colour: "D" });
    for (const reading of solveReadings(SCRAMBLE, moves, until)) analysis.push(reading);
    const result = analysis.finish(800, analysis.ending(until));
    if (!result.ok) throw new Error(result.reason);
    return result.found;
  };

  it("times one trained step from its first turn to the turn that finishes it, whatever comes after", () => {
    const { moves, steps, colour } = trained(`${SUNE} U`, 4000);
    expect(colour).toBe("D");
    expect(moves.map((m) => m.move).join(" ")).toBe(`${SUNE} U`);
    expect(steps).toEqual([
      { name: "oll", start: 0, first: moves[0]!.at, end: moves[6]!.at, case: "OLL 27", whole: null },
    ]);
  });

  it("gives a trained step that was stopped a turn early no time", () => {
    const { moves, steps } = trained("R U R' U R U2", 4000);
    expect(moves.map((m) => m.move).join(" ")).toBe("R U R' U R U2");
    expect(steps).toEqual([]);
  });

  it("says the cube was not seen when no reading came", () => {
    expect(analyse([], 0)).toEqual({ ok: false, reason: expect.stringMatching(/cube was not seen/), clip: null });
  });

  it("says no turn was seen when the timer stopped before the first turn", () => {
    const still = solveReadings(SCRAMBLE, "", 2000);
    const result = analyse(still, 500);
    expect(result).toMatchObject({ ok: false, reason: expect.stringMatching(/No turn/) });
    if (result.ok || !result.clip) throw new Error("the readings were not handed back");
    expect(unpackClip(result.clip).readings).toEqual(unpackClip(packClip("x", "", still)).readings);
  });
});
