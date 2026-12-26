import { MOVES, parseMoves } from "../cube/moves";
import type { Camera } from "../tracking/naming";

export interface Habits {
  uses: string[];
  camera: Camera;
}

const LAYERS = new Set(MOVES.map((move) => move[0]!));

export function habitsFrom(keys: readonly string[], camera: Camera): Habits {
  const moves = keys.flatMap((key) => parseMoves(key));
  if (moves.length === 0) throw new Error("There is no answer key to learn the layers from.");
  const uses = [...new Set(moves.map((move) => move[0]!))].sort();
  return { uses, camera };
}

const isNumbers = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length && value.every((n) => typeof n === "number" && Number.isFinite(n));

export function parseCamera(value: unknown): Camera | null {
  if (typeof value !== "object" || value === null) return null;
  const { matrix, side, role } = value as Record<string, unknown>;
  if (!isNumbers(matrix, 9) || (side !== 0 && side !== 1) || !isNumbers(role, 6)) return null;
  return { matrix, side, role };
}

export function parseHabits(raw: unknown): Habits | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { uses, camera } = raw as Record<string, unknown>;
  if (!Array.isArray(uses) || !uses.every((layer) => typeof layer === "string" && LAYERS.has(layer))) return null;
  const parsed = parseCamera(camera);
  return parsed && { uses: uses as string[], camera: parsed };
}
