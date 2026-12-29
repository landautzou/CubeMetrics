import { firstTurns } from "../analysis/stepCost";
import type { AnalysisRecord, CaseKey, StepRecord } from "../storage/solveStore";
import { CASES, CROSS, caseFor, type CaseSet, type TrainingCase } from "./cases";
import { triesFrom, type Try } from "./tries";

export interface CaseTime {
  look: number;
  turn: number;
  count: number;
}

export type CaseTimes = ReadonlyMap<CaseKey, CaseTime>;

const ONE_LOOK: Partial<Record<StepRecord["name"], StepRecord["name"]>> = { edges: "oll", corners: "pll" };

export function trainedAs(step: StepRecord): CaseKey | null {
  if (step.name === "cross") return CROSS;
  const key = step.case?.replace(/^OCLL /, "OLL ").replace(/^EPLL /, "PLL ") ?? null;
  return key !== null && caseFor(key) ? key : null;
}

export function caseTimes(history: readonly AnalysisRecord[]): CaseTimes {
  const sums = new Map<CaseKey, CaseTime>();
  const add = (key: CaseKey | null, look: number, turn: number) => {
    if (key === null) return;
    const sum = sums.get(key) ?? { look: 0, turn: 0, count: 0 };
    sums.set(key, { look: sum.look + look, turn: sum.turn + turn, count: sum.count + 1 });
  };
  for (const record of history) {
    const firsts = firstTurns(record);
    const seen = (step: StepRecord) => !record.gaps?.some((gap) => gap.from < step.end && gap.to > step.start);
    const look = (i: number) => firsts[i]! - record.steps[i]!.start;
    const turn = (i: number) => record.steps[i]!.end - firsts[i]!;
    record.steps.forEach((step, i) => {
      if (!seen(step)) return;
      add(trainedAs(step), look(i), turn(i));
      const next = record.steps[i + 1];
      if (step.whole === null || !next || next.name !== ONE_LOOK[step.name] || !seen(next)) return;
      add(caseFor(step.whole) && step.whole, look(i) + look(i + 1), turn(i) + turn(i + 1));
    });
  }
  return new Map(
    [...sums].map(([key, { look, turn, count }]) => [key, { look: look / count, turn: turn / count, count }]),
  );
}

const SLOWEST = 12;

export function slowestCases(times: CaseTimes): TrainingCase[] {
  const whole = ({ key }: TrainingCase) => {
    const time = times.get(key);
    return time ? time.look + time.turn : 0;
  };
  const timed = CASES.filter(({ key }) => times.has(key));
  const usual = (set: CaseSet) => {
    const group = timed.filter((one) => one.set === set);
    return group.reduce((sum, one) => sum + whole(one), 0) / group.length;
  };
  const against = new Map(timed.map((one) => [one.key, whole(one) / usual(one.set)]));
  return timed.sort((a, b) => against.get(b.key)! - against.get(a.key)!).slice(0, SLOWEST);
}

export type Mark = "learning" | "known";
export type Marks = Readonly<Record<CaseKey, Mark>>;

export const CROSS_LENGTHS = [5, 6, 7, 8] as const;
export type CrossLength = (typeof CROSS_LENGTHS)[number];

export const LISTS = ["slowest", "PLL", "OLL", "F2L", "cross"] as const;
export type ListName = (typeof LISTS)[number];

export type Ways = Readonly<Record<CaseKey, readonly { moves: string; after: number }[]>>;

export interface Training {
  list: ListName;
  picked: readonly CaseKey[];
  crossLength: CrossLength;
  marks: Marks;
  showMoves: boolean;
  ways: Ways;
  tries: readonly Try[];
}

export const casesIn = (list: ListName, slowest: readonly TrainingCase[]): readonly TrainingCase[] =>
  list === "slowest" ? slowest : CASES.filter(({ set }) => set === list);

export function toTrain(
  { list, picked }: Pick<Training, "list" | "picked">,
  slowest: readonly TrainingCase[],
): readonly CaseKey[] {
  if (list === "cross") return [CROSS];
  const keys = casesIn(list, slowest).map(({ key }) => key);
  const chosen = keys.filter((key) => picked.includes(key));
  return chosen.length > 0 ? chosen : keys;
}

const isFields = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isMark = (value: unknown): value is Mark => value === "learning" || value === "known";
const oneOf = <T>(all: readonly T[], value: unknown, otherwise: T): T => all.find((one) => one === value) ?? otherwise;

export function marksFrom(raw: unknown): Marks {
  if (!isFields(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter((entry): entry is [string, Mark] => caseFor(entry[0]) !== null && isMark(entry[1])),
  );
}

const TURNS = /^([URFDLBMESurfdlbxyz][2']?)( [URFDLBMESurfdlbxyz][2']?)*$/;
const WAYS_KEPT = 12;

export function waysFrom(raw: unknown): Ways {
  if (!isFields(raw)) return {};
  const readable = (value: unknown) =>
    (Array.isArray(value) ? (value as unknown[]) : []).flatMap((one) =>
      isFields(one) && typeof one.moves === "string" && TURNS.test(one.moves) && typeof one.after === "number"
        ? [{ moves: one.moves, after: one.after }]
        : [],
    );
  return Object.fromEntries(
    Object.entries(raw)
      .map(([key, value]) => [key, readable(value)] as const)
      .filter(([key, ways]) => caseFor(key) !== null && ways.length > 0),
  );
}

export const withWay = (ways: Ways, key: CaseKey, moves: string, after: number): Ways => ({
  ...ways,
  [key]: [...(ways[key] ?? []), { moves, after }].slice(-WAYS_KEPT),
});

export function trainingFrom(raw: unknown): Training {
  const { list, picked, crossLength, marks, showMoves, ways, tries } = isFields(raw) ? raw : {};
  return {
    list: oneOf(LISTS, list, "slowest"),
    picked: Array.isArray(picked) ? CASES.map(({ key }) => key).filter((key) => picked.includes(key)) : [],
    crossLength: oneOf(CROSS_LENGTHS, crossLength, 6),
    marks: marksFrom(marks),
    showMoves: showMoves === true,
    ways: waysFrom(ways),
    tries: triesFrom(tries),
  };
}

export function withMark(marks: Marks, keys: readonly CaseKey[], mark: Mark | null): Marks {
  const others = Object.fromEntries(Object.entries(marks).filter(([key]) => !keys.includes(key)));
  return mark === null ? others : { ...others, ...Object.fromEntries(keys.map((key) => [key, mark])) };
}

export function marksBack(marks: Marks, keys: readonly CaseKey[], before: Marks): Marks {
  const had = Object.entries(before).filter(([key]) => keys.includes(key));
  return { ...withMark(marks, keys, null), ...Object.fromEntries(had) };
}

export function createTurns(random: () => number) {
  let waiting: CaseKey[] = [];
  let last: CaseKey | null = null;
  return (picked: readonly CaseKey[]): CaseKey | null => {
    waiting = waiting.filter((key) => picked.includes(key));
    if (waiting.length === 0) waiting = [...picked];
    const fresh = waiting.filter((key) => key !== last);
    const from = fresh.length > 0 ? fresh : waiting;
    last = from[Math.floor(random() * from.length)] ?? null;
    waiting = waiting.filter((key) => key !== last);
    return last;
  };
}
