import type { AnalysisRecord, CaseKey } from "../storage/solveStore";

export const LOOK_OK = 300;

export interface StepCost {
  index: number;
  look: number;
  turn: number;
  turns: number;
  moves: string[];
  lookCost: number;
  alg: string | null;
  extraTurns: number;
  undone: string[];
  cost: number;
}

const isRotation = (move: string) => /^[xyz]/.test(move);

const quarters = (move: string) => (move.includes("2") ? 2 : move.endsWith("'") ? 3 : 1);

export function undoneTurns(moves: readonly string[]): { count: number; runs: string[] } {
  const runs: string[] = [];
  let count = 0;
  let i = 0;
  while (i < moves.length) {
    let j = i + 1;
    while (j < moves.length && moves[j]![0] === moves[i]![0]) j++;
    const run = moves.slice(i, j);
    i = j;
    if (run.length < 2 || isRotation(run[0]!)) continue;
    const left = run.reduce((sum, move) => sum + quarters(move), 0) % 4;
    const needed = left === 0 ? 0 : left === 2 ? Math.min(run.length, 2) : 1;
    if (run.length > needed) {
      count += run.length - needed;
      runs.push(run.join(" "));
    }
  }
  return { count, runs };
}

function movesByStep(record: Pick<AnalysisRecord, "moves" | "steps">): string[][] {
  const { moves, steps } = record;
  let next = 0;
  return steps.map((step, s) => {
    const taken: string[] = [];
    while (next < moves.length && (s === steps.length - 1 || moves[next]!.at < step.end))
      taken.push(moves[next++]!.move);
    if (next < moves.length && moves[next]!.at === step.end) taken.push(moves[next++]!.move);
    return taken;
  });
}

const turnCount = (moves: readonly string[]) => moves.filter((move) => !isRotation(move)).length;

export function stepCosts(
  record: Pick<AnalysisRecord, "moves" | "steps">,
  algorithms: ReadonlyMap<CaseKey, string> | null,
): StepCost[] {
  const byStep = movesByStep(record);
  return record.steps.map((step, index) => {
    const moves = byStep[index]!;
    const look = step.first - step.start;
    const turn = step.end - step.first;
    const turns = turnCount(moves);
    const lookCost = Math.max(0, look - LOOK_OK);
    const alg = step.case === null ? null : (algorithms?.get(step.case) ?? null);
    const undone = undoneTurns(moves);
    const extraTurns = alg === null ? undone.count : Math.max(0, turns - turnCount(alg.split(" ")));
    const turnCost = turns > 0 ? (turn * extraTurns) / turns : 0;
    return {
      index,
      look,
      turn,
      turns,
      moves,
      lookCost,
      alg,
      extraTurns,
      undone: undone.runs,
      cost: lookCost + turnCost,
    };
  });
}

export function costliest(costs: readonly StepCost[]): number | null {
  let best: StepCost | null = null;
  for (const cost of costs) {
    if (
      best === null ||
      cost.cost > best.cost ||
      (cost.cost === best.cost && cost.look + cost.turn > best.look + best.turn)
    )
      best = cost;
  }
  return best?.index ?? null;
}
