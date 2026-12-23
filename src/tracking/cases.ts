import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, PIECES, applyMoves, recentre, type Face, type Move } from "../cube/moves";
import { CPLL_CASES, EO_CASES, F2L_CASES, OLL_CASES, PLL_CASES } from "./caseTable";
import type { StepName, Steps, TimedMove } from "./steps";

export type CaseKey = string;

export interface StepRecord {
  name: StepName;
  start: number;
  first: number;
  end: number;
  case: CaseKey | null;
  whole: CaseKey | null;
}

const OPPOSITE: Record<Face, Face> = { U: "D", D: "U", R: "L", L: "R", F: "B", B: "F" };
const TO_TOP: Record<Face, Move[]> = { U: [], D: ["x2"], F: ["x"], B: ["x'"], R: ["z'"], L: ["z"] };
const AUFS: readonly Move[][] = [[], ["U"], ["U2"], ["U'"]];
const VIEWS: readonly Move[][] = [[], ["y"], ["y2"], ["y'"]];
const SOLVED = FACE_ORDER.map((face) => face.repeat(9)).join("");

const TOP_FACE = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const SIDES = [18, 19, 20, 9, 10, 11, 45, 46, 47, 36, 37, 38];
const SIDE_CORNERS = [18, 20, 9, 11, 45, 47, 36, 38];
const TOP_EDGES = [1, 3, 5, 7];

function relabel(facelets: string): string {
  const name = new Map(FACE_ORDER.map((face, i) => [facelets[i * 9 + 4]!, face]));
  return Array.from(facelets, (sticker) => name.get(sticker)!).join("");
}

const turned = (framed: string, rotation: readonly Move[]) => relabel(applyMoves(framed, rotation));
const stickers = (facelets: string, at: readonly number[]) => at.map((i) => facelets[i]).join("");
const least = (patterns: string[]) => patterns.reduce((a, b) => (b < a ? b : a));

export function frame(facelets: string, top: Face): string {
  return turned(recentre(facelets), TO_TOP[top]);
}

const topMask = (framed: string, at: readonly number[]) =>
  least(AUFS.map((auf) => Array.from(stickers(applyMoves(framed, auf), at), (s) => (s === "U" ? "1" : "0")).join("")));

export const ollPattern = (framed: string) => topMask(framed, [...TOP_FACE, ...SIDES]);
export const eoPattern = (framed: string) => topMask(framed, TOP_EDGES);

const sidePattern = (framed: string, at: readonly number[]) =>
  least(AUFS.flatMap((auf) => VIEWS.map((view) => stickers(turned(applyMoves(framed, auf), view), at))));

export const pllPattern = (framed: string) => sidePattern(framed, SIDES);
export const cpllPattern = (framed: string) => sidePattern(framed, SIDE_CORNERS);

function where(facelets: string, colours: string, marker: Face): number {
  const piece = PIECES.find(
    (p) => p.length === colours.length && Array.from(colours).every((c) => p.some((i) => facelets[i] === c)),
  )!;
  return piece.find((i) => facelets[i] === marker)!;
}

const slotPlace = (framed: string) => [where(framed, "DFR", "D"), where(framed, "FR", "F")] as const;
const SOLVED_SLOT = slotPlace(SOLVED).join(" ");

export function slotPatterns(framed: string): (string | null)[] {
  return VIEWS.map((view) => {
    const seen = turned(framed, view);
    if (slotPlace(seen).join(" ") === SOLVED_SLOT) return null;
    const places = AUFS.map((auf) => slotPlace(applyMoves(seen, auf)));
    const [corner, edge] = places.reduce((a, b) => (b[0] * 54 + b[1] < a[0] * 54 + a[1] ? b : a));
    return `${corner} ${edge}`;
  });
}

const named = (prefix: string, found: number | string | undefined) =>
  found === undefined ? null : `${prefix} ${found}`;

function lastLayerCase(
  name: StepName,
  previous: StepName | undefined,
  framed: string,
): [CaseKey | null, CaseKey | null] {
  const oll = OLL_CASES[ollPattern(framed)];
  const pll = PLL_CASES[pllPattern(framed)];
  if (name === "edges") return [named("EO", EO_CASES[eoPattern(framed)]), named("OLL", oll)];
  if (name === "corners") return [named("CPLL", CPLL_CASES[cpllPattern(framed)]), named("PLL", pll)];
  if (name === "oll") {
    if (ollPattern(framed) === ollPattern(SOLVED)) return ["OLL skip", null];
    return [named(previous === "edges" ? "OCLL" : "OLL", oll), null];
  }
  if (pllPattern(framed) === pllPattern(SOLVED)) return ["PLL skip", null];
  return [named(previous === "corners" ? "EPLL" : "PLL", pll), null];
}

function pairCase(before: string, after: string): CaseKey | null {
  const was = slotPatterns(before);
  const now = slotPatterns(after);
  const slot = was.findIndex((pattern, i) => pattern !== null && now[i] === null);
  return slot < 0 ? null : named("F2L", F2L_CASES[was[slot]!]);
}

export function stepCases(
  scramble: string,
  moves: readonly TimedMove[],
  steps: Steps,
  startHold: readonly Move[] = [],
): StepRecord[] {
  const top = OPPOSITE[steps.colour];
  let state = applyMoves(scrambleToFacelets(scramble), startHold);
  let done = 0;
  return steps.steps.map((step, i) => {
    const before = frame(state, top);
    state = applyMoves(
      state,
      moves.slice(done, done + step.moves.length).map((m) => m.move),
    );
    done += step.moves.length;
    const [found, whole] =
      step.name === "cross"
        ? [null, null]
        : step.name.startsWith("pair")
          ? [pairCase(before, frame(state, top)), null]
          : lastLayerCase(step.name, steps.steps[i - 1]?.name, before);
    return { name: step.name, start: step.start, first: step.first, end: step.end, case: found, whole };
  });
}
