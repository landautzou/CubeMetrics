import { fireEvent, render, screen, within } from "@testing-library/react";
import { Splits } from "./Splits";
import type { AnalysisRecord, CaseKey, MoveEvent, StepRecord } from "../storage/solveStore";

function record(
  id: number,
  parts: { name: StepRecord["name"]; look: number; moves: string; gap: number; case?: CaseKey | null }[],
) {
  const moves: MoveEvent[] = [];
  const steps: StepRecord[] = [];
  let at = 0;
  for (const part of parts) {
    const start = at;
    at += part.look;
    const first = at;
    part.moves.split(" ").forEach((move, i) => {
      if (i > 0) at += part.gap;
      moves.push({ move, at });
    });
    steps.push({ name: part.name, start, first, end: at, case: part.case ?? null, whole: null });
  }
  const solved: AnalysisRecord = {
    id,
    solveStart: id * 100_000,
    inspectionStart: null,
    ms: at,
    penalty: "OK",
    videoStart: null,
    outcome: "full",
    colour: "D",
    hold: [],
    reason: null,
    read: null,
    moves,
    steps,
  };
  return solved;
}

const SLOW_PAIR = record(1, [
  { name: "cross", look: 300, moves: "F R D R'", gap: 300 },
  { name: "pair 1", look: 300, moves: "U R U' R'", gap: 200, case: "F2L 1" },
  { name: "pair 2", look: 600, moves: "U' U' U' R R' U R' U' R", gap: 390, case: "F2L 3" },
  { name: "pll", look: 800, moves: "R U R' U'", gap: 250, case: "EPLL Ub" },
]);
const ALGS = new Map<CaseKey, string>([["F2L 3", "F' U' F"]]);

const cell = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name} `) });
const note = () => screen.getByRole("status", { name: "Picked step" });
const link = () => within(note()).getByRole("button");
const strip = (solve: AnalysisRecord, more: Partial<Parameters<typeof Splits>[0]> = {}) => (
  <Splits
    record={solve}
    algorithms={ALGS}
    movesFor={(key) => (more.algorithms === undefined ? ALGS : more.algorithms)?.get(key) ?? null}
    onOpen={() => {}}
    {...more}
  />
);

describe("Splits", () => {
  it("opens on the step that cost the most time and says what it took and what it could gain", () => {
    render(strip(SLOW_PAIR));
    expect(cell("Pair 2")).toHaveAttribute("aria-pressed", "true");
    expect(cell("Cross")).toHaveAttribute("aria-pressed", "false");
    expect(note()).toHaveTextContent("Pair 2 (F2L 3): 3.72 s · 0.60 s recognition · gain 2.03 s");
    expect(screen.getByText("2.8 TPS")).toBeInTheDocument();
  });

  it("shows another step when it is clicked", () => {
    render(strip(SLOW_PAIR));
    fireEvent.click(cell("PLL"));
    expect(cell("PLL")).toHaveAttribute("aria-pressed", "true");
    expect(note()).toHaveTextContent("PLL edges (Ub perm): 1.55 s · 0.80 s recognition · gain 0.50 s");
  });

  it("has no recognition for the cross, which is planned before the solve starts", () => {
    render(strip(SLOW_PAIR));
    fireEvent.click(cell("Cross"));
    expect(note()).toHaveTextContent(/^Cross: 1.20 s · open analysis$/);
  });

  it("picks the costliest step again for the next solve", () => {
    const { rerender } = render(strip(SLOW_PAIR));
    fireEvent.click(cell("Cross"));
    const slowCross = record(2, [
      { name: "cross", look: 2000, moves: "F R D R'", gap: 300 },
      { name: "pair 1", look: 300, moves: "U R U' R'", gap: 200 },
    ]);
    rerender(strip(slowCross));
    expect(cell("Cross")).toHaveAttribute("aria-pressed", "true");
  });

  it("moves to the costliest step when the algorithms load after it, unless a step was picked", () => {
    const wordy = record(4, [
      { name: "cross", look: 1000, moves: "F R", gap: 300 },
      { name: "pair 1", look: 300, moves: "U R U' R' U F R U", gap: 300, case: "F2L 3" },
    ]);
    const { rerender } = render(strip(wordy, { algorithms: null }));
    expect(cell("Cross")).toHaveAttribute("aria-pressed", "true");
    rerender(strip(wordy));
    expect(cell("Pair 1")).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(cell("Cross"));
    rerender(strip(wordy, { algorithms: new Map(ALGS) }));
    expect(cell("Cross")).toHaveAttribute("aria-pressed", "true");
  });

  it("opens the analysis on the step it is showing", () => {
    const onOpen = vi.fn<(step: number) => void>();
    render(strip(SLOW_PAIR, { onOpen }));
    fireEvent.click(link());
    expect(onOpen).toHaveBeenLastCalledWith(2);
    fireEvent.click(cell("PLL"));
    fireEvent.click(link());
    expect(onOpen).toHaveBeenLastCalledWith(3);
  });

  it("links to the analysis without a gain when the step has nothing to gain", () => {
    render(strip(record(3, [{ name: "pair 1", look: 200, moves: "F R D R'", gap: 300 }]), { algorithms: null }));
    expect(note()).toHaveTextContent(/^Pair 1: 1.10 s · 0.20 s recognition · open analysis$/);
  });

  it.each<[StepRecord["name"], CaseKey | null, string]>([
    ["pair 4", "F2L 24", "Pair 4 (F2L 24)"],
    ["pair 4", null, "Pair 4"],
    ["oll", "OLL 27", "OLL (27)"],
    ["oll", "OLL skip", "OLL skip"],
    ["pll", "PLL T", "PLL (T perm)"],
    ["edges", "EO line", "OLL edges (line)"],
    ["oll", "OCLL 26", "OLL corners (26)"],
    ["corners", "CPLL diagonal", "PLL corners (diagonal)"],
    ["pll", "EPLL Ua", "PLL edges (Ua perm)"],
  ])("calls %s with case %s %s", (name, found, label) => {
    render(strip(record(5, [{ name, look: 200, moves: "R U", gap: 300, case: found }])));
    expect(note()).toHaveTextContent(`${label}: 0.50 s`);
  });

  it("leaves what the camera did not see out of the TPS", () => {
    const covered = { ...SLOW_PAIR, gaps: [{ from: 1250, to: 2100 }] };
    render(strip(covered));
    expect(screen.getByText("2.6 TPS")).toBeInTheDocument();
  });
});
