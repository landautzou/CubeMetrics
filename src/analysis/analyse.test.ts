import { startAnalysis, type AnalysisKit } from "./analyse";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre } from "../cube/moves";
import { CAMERA, heldPose } from "../tracking/naming";
import { simulateReadings, turnsByCentre } from "../tracking/simulate";
import type { Reading } from "../tracking/readings";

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

function analyse(readings: readonly Reading[], start: number, scramble = SCRAMBLE) {
  const analysis = startAnalysis(scramble, KIT);
  for (const reading of readings) analysis.push(reading);
  return analysis.finish(start);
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

  it("shows the cube as far as the solve has been read, with the centres where the scramble left them", () => {
    const readings = solveReadings(SCRAMBLE, SOLUTION);
    const next = turnsByCentre(SCRAMBLE, parseMoves(SOLUTION))[7]!.at;
    const analysis = startAnalysis(SCRAMBLE, KIT);
    expect(analysis.cube()).toBe(recentre(scrambleToFacelets(SCRAMBLE)));
    for (const reading of readings.filter((r) => r.at <= next - 150)) analysis.push(reading);
    expect(analysis.cube()).toBe(recentre(applyMoves(scrambleToFacelets(SCRAMBLE), parseMoves(SUNE))));
  });

  it("says the cube was not seen when no reading came", () => {
    expect(analyse([], 0)).toEqual({ ok: false, reason: expect.stringMatching(/cube was not seen/) });
  });

  it("says no turn was seen when the timer stopped before the first turn", () => {
    const still = solveReadings(SCRAMBLE, "", 2000);
    expect(analyse(still, 500)).toEqual({ ok: false, reason: expect.stringMatching(/No turn/) });
  }, 15_000);
});
