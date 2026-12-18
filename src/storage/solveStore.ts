import type { Penalty, Solve } from "../stats/stats";

export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export interface VideoRef {
  id: string;
  bytes: number;
  type: string;
}

export interface SavedSolve extends Solve {
  id: number;
  video?: VideoRef;
}

export interface PhaseBoundary {
  phase: string;
  at: number;
}

export interface MoveEvent {
  move: string;
  at: number;
}

export interface AnalysisRecord {
  id: number;
  solveStart: number;
  inspectionStart: number | null;
  ms: number;
  penalty: Penalty;
  phases: PhaseBoundary[];
  moves: MoveEvent[];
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
  remove: (id: number) => Promise<void>;
  loadAnalysis: (id: number) => Promise<AnalysisRecord | null>;
  saveVideo: (id: string, video: Blob) => Promise<void>;
  loadVideo: (id: string) => Promise<Blob | null>;
  deleteVideo: (id: string) => Promise<void>;
  estimate: () => Promise<StorageEstimate | null>;
  persisted: () => Promise<boolean>;
  persist: () => Promise<boolean>;
}

export type StorageAccess = Pick<SolveStore, "estimate" | "persisted" | "persist">;
