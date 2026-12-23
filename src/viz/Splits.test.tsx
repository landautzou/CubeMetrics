import { fireEvent, render, screen, within } from "@testing-library/react";
import { Splits } from "./Splits";
import type { AnalysisRecord, CaseKey, MoveEvent, StepRecord } from "../storage/solveStore";

function record(
  id: number,
  parts: { name: StepRecord["name"]; look: number; moves: string; gap: number; case?: CaseKey }[],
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
  { name: "pll", look: 800, moves: "R U R' U'", gap: 250, case: "PLL Ub" },
]);
const ALGS = new Map<CaseKey, string>([["F2L 3", "F' U' F"]]);

const cell = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name} `) });

describe("Splits", () => {
  it("opens on the step that cost the most time and says why", () => {
    render(<Splits record={SLOW_PAIR} algorithms={ALGS} onOpen={() => {}} />);
    expect(cell("Pair 2")).toHaveAttribute("aria-pressed", "true");
    expect(cell("Cross")).toHaveAttribute("aria-pressed", "false");
    const note = screen.getByRole("status", { name: "Picked step" });
    expect(note).toHaveTextContent("Pair 2 F2L 3");
    expect(note).toHaveTextContent("2.38 s to gain");
    expect(note).toHaveTextContent("9 turns, J Perm's F' U' F takes 3");
    expect(note).toHaveTextContent("Undone: U' U' U', R R'");
    expect(note).toHaveTextContent("Looked 0.60 s");
  });

  it("shows another step when it is clicked", () => {
    render(<Splits record={SLOW_PAIR} algorithms={ALGS} onOpen={() => {}} />);
    fireEvent.click(cell("PLL"));
    expect(cell("PLL")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status", { name: "Picked step" })).toHaveTextContent("Looked 0.80 s");
  });

  it("picks the costliest step again for the next solve", () => {
    const { rerender } = render(<Splits record={SLOW_PAIR} algorithms={ALGS} onOpen={() => {}} />);
    fireEvent.click(cell("Cross"));
    const slowCross = record(2, [
      { name: "cross", look: 2000, moves: "F R D R'", gap: 300 },
      { name: "pair 1", look: 300, moves: "U R U' R'", gap: 200 },
    ]);
    rerender(<Splits record={slowCross} algorithms={ALGS} onOpen={() => {}} />);
    expect(cell("Cross")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("status", { name: "Picked step" })).toHaveTextContent("Looked 2.00 s");
  });

  it("lines each step's box up with where that step starts and ends on the graph", () => {
    render(<Splits record={SLOW_PAIR} algorithms={ALGS} onOpen={() => {}} />);
    const boxes = screen.getAllByRole("button", { pressed: false }).concat(cell("Pair 2"));
    const lefts = boxes.map((b) => parseFloat(b.style.left)).sort((a, b) => a - b);
    const graph = screen.getByRole("img", { name: /Turns a second/ });
    const edges = Array.from(graph.querySelectorAll("[data-edge]"), (l) => Number(l.getAttribute("x1")) / 10);
    expect(edges.map((x) => x.toFixed(2))).toEqual(lefts.slice(1).map((x) => x.toFixed(2)));
    const steps = SLOW_PAIR.steps;
    const total = steps.at(-1)!.end - steps[0]!.start;
    expect(lefts[1]).toBeCloseTo(((steps[1]!.start - steps[0]!.start) / total) * 100, 3);
  });

  it("opens the full analysis", () => {
    const onOpen = vi.fn<() => void>();
    render(<Splits record={SLOW_PAIR} algorithms={ALGS} onOpen={onOpen} />);
    fireEvent.click(
      within(screen.getByRole("region", { name: "Last solve" })).getByRole("button", { name: "Open analysis" }),
    );
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("says when no step had time to gain", () => {
    const clean = record(3, [{ name: "cross", look: 200, moves: "F R D R'", gap: 300 }]);
    render(<Splits record={clean} algorithms={null} onOpen={() => {}} />);
    expect(screen.getByRole("status", { name: "Picked step" })).toHaveTextContent("Nothing to gain here");
  });
});
