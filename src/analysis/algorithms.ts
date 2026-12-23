import { parseMoves } from "../cube/moves";
import type { CaseKey } from "../tracking/cases";

export interface Algorithms {
  byCase: ReadonlyMap<CaseKey, string>;
  all: string[];
}

interface Listed {
  set: string;
  name: string;
  alg: string;
}

const TWO_LOOK: Record<string, CaseKey> = {
  "Dot Shape": "EO dot",
  "L-Shape": "EO L",
  "I-Shape": "EO line",
  Headlights: "CPLL adjacent",
  Diagonal: "CPLL diagonal",
};
const CORNERS_ONLY = new Set(["21", "22", "23", "24", "25", "26", "27"]);
const EDGES_ONLY = new Set(["Ua", "Ub", "H", "Z"]);

function keysOf({ set, name }: Listed): CaseKey[] {
  if (set === "2-Look OLL" || set === "2-Look PLL") return TWO_LOOK[name] ? [TWO_LOOK[name]] : [];
  if (set === "OLL") return CORNERS_ONLY.has(name) ? [`OLL ${name}`, `OCLL ${name}`] : [`OLL ${name}`];
  if (set === "PLL") return EDGES_ONLY.has(name) ? [`PLL ${name}`, `EPLL ${name}`] : [`PLL ${name}`];
  if (set === "F2L") return [name];
  return [];
}

const isMoves = (alg: string) => {
  try {
    return parseMoves(alg).length > 0;
  } catch {
    return false;
  }
};

function listed(raw: unknown): Listed[] | null {
  if (typeof raw !== "object" || raw === null || !Array.isArray((raw as { sets?: unknown }).sets)) return null;
  const found: Listed[] = [];
  for (const set of (raw as { sets: unknown[] }).sets) {
    const { name, cases } = (set ?? {}) as { name?: unknown; cases?: unknown };
    if (typeof name !== "string" || !Array.isArray(cases)) return null;
    for (const entry of cases) {
      const { name: caseName, alg } = (entry ?? {}) as { name?: unknown; alg?: unknown };
      if (typeof caseName !== "string" || typeof alg !== "string" || !isMoves(alg)) return null;
      found.push({ set: name, name: caseName, alg });
    }
  }
  return found;
}

export function parseAlgorithms(raw: unknown): Algorithms | null {
  const cases = listed(raw);
  if (cases === null) return null;
  const byCase = new Map<CaseKey, string>();
  for (const entry of cases) for (const key of keysOf(entry)) byCase.set(key, entry.alg);
  return { byCase, all: cases.map((entry) => entry.alg) };
}
