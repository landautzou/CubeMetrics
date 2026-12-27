import { scrambleToFacelets } from "../cube/cube";
import { FACE_ORDER, applyMoves, invertMoves, parseMoves, recentre, type Move } from "../cube/moves";
import type { CaseKey } from "../tracking/cases";
import type { Drill } from "../tracking/drill";
import { ALGORITHMS, type CaseSet } from "./algorithms";

export type { CaseSet };

export interface TrainingCase {
  key: CaseKey;
  set: CaseSet;
  moves: string;
  facelets: string;
}

const SOLVED = scrambleToFacelets("");
const CENTRES = [4, 13, 22, 31, 40, 49];
const TILTS = ["", "x", "x2", "x'", "z", "z'"];
const SPINS = ["", "y", "y2", "y'"];
const HOLDS = TILTS.flatMap((tilt) => SPINS.map((spin) => parseMoves(`${tilt} ${spin}`)));
const U_TURNS = ["", "U", "U2", "U'"];

const centred = (facelets: string) => CENTRES.every((place, i) => facelets[place] === FACE_ORDER[i]);

function undoing(moves: string): Move[] {
  const back = invertMoves(parseMoves(moves));
  const hold = HOLDS.find((turns) => centred(applyMoves(SOLVED, [...turns, ...back])))!;
  return [...hold, ...back];
}

const caseOf = (set: CaseSet, [name, moves]: readonly [string, string]): TrainingCase => ({
  key: `${set} ${name}`,
  set,
  moves,
  facelets: recentre(applyMoves(SOLVED, undoing(moves))),
});

export const CASES: readonly TrainingCase[] = (["PLL", "OLL", "F2L"] as const).flatMap((set) =>
  ALGORITHMS[set].map((entry) => caseOf(set, entry)),
);

const BY_KEY = new Map(CASES.map((one) => [one.key, one]));

export const solvedBy = ({ key, set }: TrainingCase, moves: string): TrainingCase =>
  caseOf(set, [key.slice(set.length + 1), moves]);

export const caseFor = (key: CaseKey): TrainingCase | null => BY_KEY.get(key) ?? null;

const pick = <T>(from: readonly T[], random: () => number): T => from[Math.floor(random() * from.length)]!;

const STILL_TO_DO: Record<CaseSet, readonly CaseSet[]> = { PLL: [], OLL: ["PLL"], F2L: ["PLL", "OLL"] };

export function setupFor({ set, moves }: TrainingCase, random: () => number): string {
  const later = STILL_TO_DO[set].flatMap((next) => undoing(pick(ALGORITHMS[next], random)[1]));
  return [pick(U_TURNS, random), ...later, ...undoing(moves), pick(U_TURNS, random)].filter(Boolean).join(" ");
}

export const CROSS = "Cross";

export const STEP: Record<CaseSet, Drill["step"]> = { PLL: "pll", OLL: "oll", F2L: "pair 4" };

const BOTTOM = "U";

export const drillFor = (key: CaseKey): Drill => {
  const found = caseFor(key);
  return { key, step: found ? STEP[found.set] : "cross", colour: BOTTOM };
};

const TURNED_OVER: Record<string, string> = { U: "D", D: "U", L: "R", R: "L" };

export const turnedOver = (moves: string): string => moves.replace(/[UDLR]/g, (face) => TURNED_OVER[face]!);
