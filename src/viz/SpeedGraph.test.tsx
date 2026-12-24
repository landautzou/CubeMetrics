import { fireEvent, render, screen, within } from "@testing-library/react";
import { SpeedGraph, type SpeedGraphProps } from "./SpeedGraph";
import type { MoveEvent, StepRecord } from "../storage/solveStore";

const step = (name: StepRecord["name"], start: number, end: number): StepRecord => ({
  name,
  start,
  first: start,
  end,
  case: null,
  whole: null,
});
const every = (ms: number, to: number): MoveEvent[] =>
  Array.from({ length: Math.floor(to / ms) }, (_, i) => ({ move: "R", at: (i + 1) * ms }));

const SOLVE = {
  moves: every(250, 12_000),
  steps: [step("cross", 0, 3000), step("pair 1", 3000, 6000), step("edges", 6000, 12_000)],
};
const graph = (props: Partial<SpeedGraphProps> = {}) => (
  <SpeedGraph record={SOLVE} picked={null} onPick={() => {}} {...props} />
);
const show = (props?: Partial<SpeedGraphProps>) => render(graph(props)).container;
const all = (root: Element, part: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-part="${part}"]`));
const xs = (path: Element) => Array.from(path.getAttribute("d")!.matchAll(/[ML]([\d.]+)/g), (m) => Number(m[1]));

describe("SpeedGraph", () => {
  it("names every step with its time, over the stretch it took", () => {
    show();
    const names = screen.getAllByRole("button");
    expect(names.map((b) => b.getAttribute("aria-label"))).toEqual([
      "Cross 3.00 s",
      "Pair 1 3.00 s",
      "OLL edges 6.00 s",
    ]);
    expect(names.map((b) => [b.style.left, b.style.width])).toEqual([
      ["0%", "25%"],
      ["25%", "25%"],
      ["50%", "50%"],
    ]);
  });

  it("picks a step from its name and from the plot under it", () => {
    const onPick = vi.fn<(index: number) => void>();
    const root = show({ onPick });
    fireEvent.click(screen.getByRole("button", { name: /^Pair 1 / }));
    expect(onPick).toHaveBeenLastCalledWith(1);
    const plot = root.querySelector("svg")!;
    plot.getBoundingClientRect = () => new DOMRect(100, 0, 1000, 170);
    fireEvent.click(plot, { clientX: 700 });
    expect(onPick).toHaveBeenLastCalledWith(2);
    fireEvent.click(plot, { clientX: 120 });
    expect(onPick).toHaveBeenLastCalledWith(0);
  });

  it("marks the picked step's name, stretch and part of the line, and nothing when none is picked", () => {
    const { container, rerender } = render(graph());
    expect(all(container, "picked")).toEqual([]);
    expect(screen.queryByRole("button", { pressed: true })).toBeNull();
    rerender(graph({ picked: 1 }));
    expect(screen.getByRole("button", { pressed: true })).toHaveAccessibleName("Pair 1 3.00 s");
    const [box] = all(container, "picked");
    expect([box!.style.left, box!.style.width]).toEqual(["25%", "25%"]);
    const [line] = all(container, "picked-line");
    expect([xs(line!)[0], xs(line!).at(-1)]).toEqual([250, 500]);
  });

  it("labels the turns a second and the time every five seconds", () => {
    show();
    for (const label of ["0", "4", "8", "0s", "5s", "10s"]) expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByText("12")).toBeNull();
    expect(parseFloat(screen.getByText("5s").style.left)).toBeCloseTo((5 / 12) * 100, 3);
  });

  it("makes room for a faster solve", () => {
    show({ record: { ...SOLVE, moves: every(100, 12_000) } });
    expect(screen.getByText("12")).toBeInTheDocument();
  });

  it("draws the average as a line at its height", () => {
    const root = show({ height: 106 });
    const [average] = all(root, "average");
    expect(parseFloat(average!.style.top)).toBeCloseTo(106 - (4 / 8) * 100);
  });

  it("has no numbers in the strip", () => {
    const root = show({ strip: true });
    expect(within(root).queryByText("0")).toBeNull();
    expect(within(root).queryByText("5s")).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("breaks the line and the average where the cube was not seen, and says so", () => {
    const root = show({ record: { ...SOLVE, gaps: [{ from: 3600, to: 4800 }] } });
    const lines = all(root, "line");
    expect(lines.map((line) => [xs(line)[0], xs(line).at(-1)])).toEqual([
      [0, 300],
      [400, 1000],
    ]);
    expect(all(root, "average").map((l) => [l.style.left, l.style.width])).toEqual([
      ["0%", "30%"],
      ["40%", "60%"],
    ]);
    expect(screen.getByText("not seen")).toBeInTheDocument();
  });

  it("breaks the strip's line where the cube was not seen without a label", () => {
    const root = show({ strip: true, record: { ...SOLVE, gaps: [{ from: 3600, to: 4800 }] } });
    expect(all(root, "line")).toHaveLength(2);
    expect(screen.queryByText("not seen")).toBeNull();
  });

  it("shows where the replay is, except on an edge of the picked step", () => {
    const { container, rerender } = render(graph({ picked: 1, now: 4500 }));
    expect(all(container, "now")[0]!.style.left).toBe("37.5%");
    for (const now of [null, 3000, 6005, 12_500]) {
      rerender(graph({ picked: 1, now }));
      expect(all(container, "now")).toEqual([]);
    }
    rerender(graph({ picked: 0, now: 6000 }));
    expect(all(container, "now")).toHaveLength(1);
  });

  it("shortens a name that does not fit, then drops the time, then the name", () => {
    const widths: Record<string, number> = { Cross: 34, "Pair 1": 38, P1: 14, "OLL edges": 60, EO: 17, OLL: 24 };
    const room = [40, 30, 20, 10];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private changed: () => void) {}
        observe() {
          this.changed();
        }
        disconnect() {}
      },
    );
    const wide = vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
      return widths[this.textContent!] ?? 27;
    });
    const inside = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return room[screen.getAllByRole("button").indexOf(this)] ?? 0;
    });
    show({ record: { ...SOLVE, steps: [...SOLVE.steps, step("oll", 12_000, 12_500)] } });
    expect(screen.getAllByRole("button").map((b) => b.dataset.fit)).toEqual(["long", "short", "name", "none"]);
    wide.mockRestore();
    inside.mockRestore();
    vi.unstubAllGlobals();
  });
});
