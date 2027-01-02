import { FACE_ORDER, parseMoves, type Face } from "../cube/moves";
import { PENALTIES, type Penalty, type Solve } from "../stats/stats";
import type { CaseKey, StepRecord } from "../tracking/cases";
import type { Ending } from "../tracking/ending";
import type { Gap } from "../tracking/reconstruct";
import type { StepName } from "../tracking/steps";

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface VideoRef {
  id: string;
  bytes: number;
  type: string;
}

export interface SavedSolve extends Solve {
  id: number;
  video?: VideoRef;
  imported?: true;
}

export interface MoveEvent {
  move: string;
  at: number;
}

export type { CaseKey, StepRecord };

export interface ReadStats {
  seconds: number;
  frames: number;
  read: number;
  seen: number;
  longestGapMs: number;
}

export interface AnalysisRecord {
  id: number;
  solveStart: number;
  inspectionStart: number | null;
  ms: number;
  penalty: Penalty;
  videoStart: number | null;
  outcome: "full" | "partial" | "noFit" | "failed" | "none";
  colour: Face | null;
  hold: string[];
  start?: string;
  ending?: Ending;
  gaps?: Gap[];
  reason: string | null;
  read: ReadStats | null;
  moves: MoveEvent[];
  steps: StepRecord[];
}

const STEP_NAMES: Record<StepName, true> = {
  cross: true,
  "pair 1": true,
  "pair 2": true,
  "pair 3": true,
  "pair 4": true,
  edges: true,
  oll: true,
  corners: true,
  pll: true,
};
const OUTCOMES: Record<AnalysisRecord["outcome"], true> = {
  full: true,
  partial: true,
  noFit: true,
  failed: true,
  none: true,
};

const ENDINGS: Record<Ending, true> = { solved: true, "+2": true, DNF: true, unsure: true };

type Fields = Record<string, unknown>;
export const isId = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) > 0;
const isFields = (value: unknown): value is Fields => typeof value === "object" && value !== null;
const isTime = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isTimeOrNull = (value: unknown): value is number | null => value === null || isTime(value);
const isCase = (value: unknown): value is CaseKey | null => value === null || typeof value === "string";
const isKey = <T extends string>(keys: Record<T, true>, value: unknown): value is T =>
  typeof value === "string" && Object.hasOwn(keys, value);
const isIn = <T>(values: readonly T[], value: unknown): value is T => (values as readonly unknown[]).includes(value);

function parseStep(value: unknown): StepRecord | null {
  if (!isFields(value)) return null;
  const { name, start, first, end, case: key, whole } = value;
  if (!isKey(STEP_NAMES, name) || !isTime(start) || !isTime(first) || !isTime(end)) return null;
  if (!isCase(key) || !isCase(whole)) return null;
  return { name, start, first, end, case: key, whole };
}

function parseMove(value: unknown): MoveEvent | null {
  if (!isFields(value) || typeof value.move !== "string" || !isTime(value.at)) return null;
  return { move: value.move, at: value.at };
}

function parseGap(value: unknown): Gap | null {
  if (!isFields(value) || !isTime(value.from) || !isTime(value.to)) return null;
  return { from: value.from, to: value.to };
}

const isRotation = (value: unknown): value is string => typeof value === "string" && /^[xyz]['2]?$/.test(value);

function isAlgorithm(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return parseMoves(value).length > 0;
  } catch {
    return false;
  }
}

function parseRead(value: unknown): ReadStats | null | undefined {
  if (value === null) return null;
  if (!isFields(value)) return undefined;
  const { seconds, frames, read = frames, seen, longestGapMs } = value;
  if (!isTime(seconds) || !isTime(frames) || !isTime(read) || !isTime(seen) || !isTime(longestGapMs)) return undefined;
  return { seconds, frames, read, seen, longestGapMs };
}

function parseAll<T>(values: unknown, parse: (value: unknown) => T | null): T[] | null {
  if (!Array.isArray(values)) return null;
  const parsed: T[] = [];
  for (const value of values) {
    const item = parse(value);
    if (item === null) return null;
    parsed.push(item);
  }
  return parsed;
}

export function parseAnalysis(value: unknown): AnalysisRecord | null {
  if (!isFields(value)) return null;
  const { id, solveStart, inspectionStart, ms, penalty } = value;
  const { videoStart = null, outcome = "none", colour = null, steps = [], hold = [], reason = null } = value;
  const { start, ending } = value;
  const read = parseRead(value.read ?? null);
  if (!isId(id) || !isTime(solveStart) || !isTimeOrNull(inspectionStart) || !isTime(ms) || !isTimeOrNull(videoStart))
    return null;
  if (!isIn(PENALTIES, penalty) || !isKey(OUTCOMES, outcome) || !(colour === null || isIn(FACE_ORDER, colour)))
    return null;
  const parsedMoves = parseAll(value.moves, parseMove);
  const parsedSteps = parseAll(steps, parseStep);
  const parsedGaps = value.gaps === undefined ? undefined : parseAll(value.gaps, parseGap);
  if (parsedMoves === null || parsedSteps === null || parsedGaps === null) return null;
  if (!Array.isArray(hold) || !hold.every(isRotation)) return null;
  if (start !== undefined && !isAlgorithm(start)) return null;
  if (ending !== undefined && !isKey(ENDINGS, ending)) return null;
  if (read === undefined || !(reason === null || typeof reason === "string")) return null;
  return {
    id,
    solveStart,
    inspectionStart,
    ms,
    penalty,
    videoStart,
    outcome,
    colour,
    hold: [...hold],
    ...(start === undefined ? {} : { start }),
    ...(ending === undefined ? {} : { ending }),
    ...(parsedGaps === undefined ? {} : { gaps: parsedGaps }),
    reason,
    read,
    moves: parsedMoves,
    steps: parsedSteps,
  };
}

export interface StorageEstimate {
  usage: number;
  quota: number;
}

export interface StoredSolve {
  solve: SavedSolve;
  analysis: AnalysisRecord;
}

export interface SolveStore {
  readonly videoProblem: string | null;
  load: () => Promise<SavedSolve[]>;
  add: (solve: SavedSolve, analysis: AnalysisRecord) => Promise<void>;
  addAll: (entries: StoredSolve[]) => Promise<void>;
  update: (solve: SavedSolve) => Promise<void>;
  updateAll: (solves: readonly SavedSolve[]) => Promise<void>;
  remove: (id: number) => Promise<void>;
  loadAnalysis: (id: number) => Promise<AnalysisRecord | null>;
  saveAnalysis: (record: AnalysisRecord) => Promise<void>;
  analyses: () => Promise<AnalysisRecord[]>;
  saveVideo: (id: string, video: Blob) => Promise<void>;
  loadVideo: (id: string) => Promise<Blob | null>;
  deleteVideo: (id: string) => Promise<void>;
  estimate: () => Promise<StorageEstimate | null>;
  persisted: () => Promise<boolean>;
  persist: () => Promise<boolean>;
}

export type StorageAccess = Pick<SolveStore, "estimate" | "persisted" | "persist">;
