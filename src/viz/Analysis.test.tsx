import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Analysis } from "./Analysis";
import { STEP_MS } from "./CubeNet";
import { scrambleToFacelets } from "../cube/cube";
import { applyMoves, parseMoves, recentre } from "../cube/moves";
import type { AnalysisRecord, MoveEvent, StepRecord } from "../storage/solveStore";

const SUNE = "R U R' U R U2 R'";

const step = (
  name: StepRecord["name"],
  start: number,
  first: number,
  end: number,
  key: string | null = null,
  whole: string | null = null,
): StepRecord => ({ name, start, first, end, case: key, whole });

const record = (
  id: number,
  steps: StepRecord[],
  options: { moves?: MoveEvent[]; videoStart?: number | null; solveStart?: number } = {},
): AnalysisRecord => ({
  id,
  solveStart: options.solveStart ?? 1_000_000 + id * 60_000,
  inspectionStart: null,
  ms: steps.at(-1)?.end ?? 0,
  penalty: "OK",
  videoStart: options.videoStart ?? null,
  outcome: "full",
  colour: "U",
  hold: [],
  moves: options.moves ?? [],
  steps,
});

const oneLook = (id: number, pll: StepRecord, extra: StepRecord[] = []) =>
  record(id, [step("cross", 0, 400, 2000), ...extra, pll]);

function show(
  current: AnalysisRecord,
  history: AnalysisRecord[] = [current],
  more: Partial<Parameters<typeof Analysis>[0]> = {},
) {
  return render(
    <Analysis record={current} history={history} scramble="F2 D L'" video={null} algorithms={null} {...more} />,
  );
}

const rows = () => within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
const rowOf = (title: RegExp) => rows().find((r) => title.test(r.textContent ?? ""))!;
const lines = (row: HTMLElement) => Array.from(row.querySelectorAll(".cm-step-line"), (l) => l.textContent);

describe("step rows", () => {
  it("writes each step in the owner's format, look then turn in seconds", () => {
    show(
      record(4, [
        step("cross", 0, 400, 2000),
        step("pair 1", 2000, 2500, 3500, "F2L 12"),
        step("pair 2", 3500, 3600, 4800),
        step("oll", 4800, 5400, 6600, "OLL 27"),
        step("pll", 20000, 20900, 22700, "PLL T"),
      ]),
    );
    expect(rows().map((r) => lines(r)[0])).toEqual([
      "Cross look: 0.40 | turn: 1.60",
      "Pair 1 F2L 12 look: 0.50 | turn: 1.00",
      "Pair 2 look: 0.10 | turn: 1.20",
      "OLL 27 look: 0.60 | turn: 1.20",
      "PLL T perm look: 0.90 | turn: 1.80",
    ]);
  });

  it("names the parts of a two-look last layer and the skips", () => {
    show(
      record(4, [
        step("cross", 0, 400, 2000),
        step("edges", 2000, 2300, 2900, "EO line", "OLL 45"),
        step("oll", 2900, 3100, 4000, "OCLL 26"),
        step("corners", 4000, 4500, 5500, "CPLL adjacent", "PLL T"),
        step("pll", 5500, 5800, 6700, "EPLL Ua"),
      ]),
    );
    expect(rows().map((r) => lines(r)[0]!.replace(/ look.*/, ""))).toEqual([
      "Cross",
      "OLL edges (line)",
      "OLL corners 26",
      "PLL corners (adjacent)",
      "PLL edges (Ua perm)",
    ]);
    show(
      record(5, [
        step("cross", 0, 400, 2000),
        step("oll", 2000, 2000, 2000, "OLL skip"),
        step("pll", 2000, 2400, 2600, "PLL skip"),
      ]),
    );
    expect(screen.getAllByText(/skip look/).map((l) => l.textContent)).toEqual([
      "OLL skip look: 0.00 | turn: 0.00",
      "PLL skip look: 0.40 | turn: 0.20",
    ]);
  });

  it("averages only earlier solves with the same step and case, and says how many", () => {
    const current = oneLook(4, step("pll", 20000, 20900, 22700, "PLL T"));
    const history = [
      oneLook(1, step("pll", 9000, 10000, 11400, "PLL T")),
      oneLook(2, step("pll", 9000, 9800, 11600, "PLL T")),
      oneLook(3, step("pll", 9000, 12000, 15000, "PLL Ja")),
      current,
      oneLook(5, step("pll", 9000, 15000, 19000, "PLL T")),
      record(6, [step("cross", 0, 400, 2000), step("corners", 2000, 2300, 3000, "CPLL adjacent", "PLL T")], {
        solveStart: 0,
      }),
    ];
    show(current, history);
    expect(lines(rowOf(/^PLL T perm/))).toEqual([
      "PLL T perm look: 0.90 | turn: 1.80",
      "average: look: 0.90, turn 1.60 (2 solves)",
    ]);
  });

  it("counts a case solved in any pair slot, and averages every earlier cross", () => {
    const current = record(4, [step("cross", 0, 400, 2000), step("pair 1", 2000, 2500, 3500, "F2L 12")]);
    const earlier = record(1, [step("cross", 0, 600, 2600), step("pair 3", 5000, 5300, 6300, "F2L 12")]);
    show(current, [earlier, current]);
    expect(lines(rowOf(/^Cross/))[1]).toBe("average: look: 0.60, turn 2.00 (1 solve)");
    expect(lines(rowOf(/^Pair 1/))[1]).toBe("average: look: 0.30, turn 1.00 (1 solve)");
  });

  it("shows no average row for a case with no earlier solves", () => {
    const current = oneLook(4, step("pll", 20000, 20900, 22700, "PLL T"));
    show(current, [current, oneLook(9, step("pll", 9000, 10000, 11000, "PLL T"))]);
    expect(lines(rowOf(/^PLL T perm/))).toEqual(["PLL T perm look: 0.90 | turn: 1.80"]);
  });

  it("shows the one-look average of the whole case under a two-look part", () => {
    const current = record(4, [
      step("cross", 0, 400, 2000),
      step("edges", 2000, 2300, 2900, "EO line", "OLL 45"),
      step("oll", 2900, 3100, 4000, "OCLL 26"),
      step("corners", 4000, 4500, 5500, "CPLL adjacent", "PLL T"),
      step("pll", 5500, 5800, 6700, "EPLL Ua"),
    ]);
    const earlier = record(1, [
      step("cross", 0, 400, 2000),
      step("oll", 2000, 2700, 3800, "OLL 45"),
      step("pll", 3800, 4600, 6200, "PLL T"),
    ]);
    show(current, [earlier, current]);
    expect(lines(rowOf(/^OLL edges/))).toEqual([
      "OLL edges (line) look: 0.30 | turn: 0.60",
      "one-look OLL 45 average: look: 0.70, turn 1.10 (1 solve)",
    ]);
    expect(lines(rowOf(/^PLL corners/))[1]).toBe("one-look PLL T perm average: look: 0.80, turn 1.60 (1 solve)");
    expect(lines(rowOf(/^OLL corners/))).toHaveLength(1);
  });
});

const burst = (from: number, count: number, every: number): MoveEvent[] =>
  Array.from({ length: count }, (_, i) => ({ move: i % 2 ? "U" : "R", at: from + i * every }));

describe("speed graph", () => {
  const moves = [...burst(500, 4, 400), ...burst(3000, 12, 100)];
  const solve = (videoStart: number | null = null) =>
    record(4, [step("cross", 0, 500, 1700), step("pair 1", 1700, 3000, 4100, "F2L 12")], { moves, videoStart });

  function graph(current = solve(), video: string | null = "blob:solve-4") {
    const { container } = show(current, [current], { video });
    const svg = screen.getByRole("slider", { name: "Turns per second" });
    vi.spyOn(svg, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ x: 100, y: 0, width: 760, height: 170 }));
    return { svg, video: container.querySelector("video") };
  }

  const xOf = (element: Element) => Number(element.getAttribute("x1"));

  it("draws a band per step and a tick per move", () => {
    const { svg } = graph();
    expect(
      within(svg)
        .getAllByTestId("band")
        .map((b) => b.querySelector("title")?.textContent),
    ).toEqual(["Cross 0.00 to 1.70 s", "Pair 1 F2L 12 1.70 to 4.10 s"]);
    expect(within(svg).getAllByTestId("move")).toHaveLength(moves.length);
  });

  it("reads higher turns per second inside a burst than in a slow stretch", () => {
    const { svg } = graph();
    const tps = (clientX: number) => {
      fireEvent.pointerMove(svg, { clientX, clientY: 50 });
      return Number(/([\d.]+) turns\/s/.exec(screen.getByRole("tooltip").textContent ?? "")![1]);
    };
    const slow = tps(100 + 760 * 0.25);
    const fast = tps(100 + 760 * 0.8);
    expect(fast).toBeGreaterThan(slow * 2);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Pair 1 F2L 12");
  });

  it("moves the video and the playhead to the clicked time", () => {
    const { svg, video } = graph(solve(-500));
    fireEvent.click(svg, { clientX: 100 + 380, clientY: 50 });
    const at = Number(svg.getAttribute("aria-valuenow"));
    expect(at).toBeGreaterThan(1);
    expect(video!.currentTime).toBeCloseTo(at + 0.5, 2);
    expect(xOf(within(svg).getByTestId("playhead"))).toBeCloseTo(380, 0);
  });

  it("keeps the playhead on the video's time as it plays", () => {
    const { svg, video } = graph(solve(-500));
    const before = xOf(within(svg).getByTestId("playhead"));
    video!.currentTime = 2.5;
    fireEvent.timeUpdate(video!);
    expect(svg).toHaveAttribute("aria-valuenow", "2");
    expect(xOf(within(svg).getByTestId("playhead"))).toBeGreaterThan(before);
  });

  it("treats a video with no known start as starting with the timer", () => {
    const { svg, video } = graph(solve(null));
    video!.currentTime = 3;
    fireEvent.timeUpdate(video!);
    expect(svg).toHaveAttribute("aria-valuenow", "3");
  });

  it("moves the playhead to the clicked time without a video too", () => {
    const { svg } = graph(solve(), null);
    expect(within(svg).queryByTestId("playhead")).toBeNull();
    fireEvent.click(svg, { clientX: 100 + 380, clientY: 50 });
    expect(xOf(within(svg).getByTestId("playhead"))).toBeCloseTo(380, 0);
  });
});

describe("cubes", () => {
  const SCRAMBLE = "F2 D L'";
  const moves: MoveEvent[] = [
    { move: "x2", at: 100 },
    { move: "D", at: 400 },
    { move: "R", at: 2500 },
    { move: "U'", at: 2700 },
    { move: "R'", at: 2900 },
    ...SUNE.split(" ").map((move, i) => ({ move, at: 5000 + i * 100 })),
  ];
  const current = (videoStart: number | null = null) =>
    record(
      4,
      [step("cross", 0, 100, 400), step("pair 1", 400, 2500, 2900, "F2L 1"), step("oll", 2900, 5000, 5600, "OLL 27")],
      { moves, videoStart },
    );
  const after = (text: string) => recentre(applyMoves(scrambleToFacelets(SCRAMBLE), parseMoves(text)));
  const SOLVED = scrambleToFacelets("");
  const colours = (net: HTMLElement) =>
    Array.from(net.querySelectorAll<HTMLElement>(".sticker"), (s) => s.dataset.color).join("");
  const netIn = (row: HTMLElement, who: string) => within(row).getByRole("img", { name: `${who} cube` });
  const play = (moves: number) => {
    for (let i = 0; i < moves; i++) act(() => void vi.advanceTimersByTime(STEP_MS));
  };

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("shows the cube at the video's time beside the video, with the centres where the scramble left them", () => {
    const { container } = show(current(-500), [current(-500)], { video: "blob:solve-4" });
    const net = screen.getByRole("img", { name: "Cube at the playhead" });
    const video = container.querySelector("video")!;
    video.currentTime = 0.5 + 2.6;
    fireEvent.timeUpdate(video);
    expect(colours(net)).toBe(after("x2 D R"));
    video.currentTime = 0.5 + 9;
    fireEvent.timeUpdate(video);
    expect(colours(net)).toBe(after(`x2 D R U' R' ${SUNE}`));
  });

  it("steps through the owner's moves from the position before the step, and the J Perm algorithm into the solved cube", () => {
    show(current(), [current()], { algorithms: new Map([["OLL 27", SUNE]]) });
    const pair = netIn(rowOf(/^Pair 1/), "your moves");
    const oll = rowOf(/^OLL 27/);
    const reference = netIn(oll, "J Perm");
    expect(colours(pair)).toBe(after("x2 D"));
    expect(colours(netIn(oll, "your moves"))).toBe(after("x2 D R U' R'"));
    expect(colours(reference)).not.toBe(SOLVED);
    play(3);
    expect(colours(pair)).toBe(after("x2 D R U' R'"));
    play(4);
    expect(colours(netIn(oll, "your moves"))).toBe(after(`x2 D R U' R' ${SUNE}`));
    expect(colours(reference)).toBe(SOLVED);
    expect(within(oll).getAllByText(SUNE)).toHaveLength(2);
  });

  it("shows only the owner's moves when there is no algorithm list", () => {
    show(current());
    expect(within(rowOf(/^Pair 1/)).getByText("R U' R'")).toBeInTheDocument();
    expect(screen.queryByText("J Perm")).toBeNull();
    expect(within(rowOf(/^Cross/)).queryByRole("img")).toBeNull();
  });
});
