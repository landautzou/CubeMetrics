import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Analysis } from "./Analysis";
import type { CubeView } from "../cube/view";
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
  reason: null,
  read: null,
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
    <Analysis
      record={current}
      history={history}
      scramble="F2 D L'"
      video={null}
      algorithms={null}
      showCube={() => ({ jump: () => {}, turn: () => {}, play: () => {}, stop: () => {} })}
      {...more}
    />,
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

describe("the solve's cube", () => {
  const moves: MoveEvent[] = [
    { move: "D", at: 400 },
    { move: "R", at: 2500 },
    { move: "U'", at: 2700 },
    { move: "R'", at: 2900 },
    ...SUNE.split(" ").map((move, i) => ({ move, at: 5000 + i * 100 })),
  ];
  const current = (videoStart: number | null) => ({
    ...record(
      4,
      [step("cross", 0, 400, 400), step("pair 1", 400, 2500, 2900, "F2L 1"), step("oll", 2900, 5000, 5600, "OLL 27")],
      { moves, videoStart },
    ),
    hold: ["x2"],
  });

  function solveCube(options: { video?: string | null; algorithms?: ReadonlyMap<string, string> } = {}) {
    const calls: string[] = [];
    const view: CubeView = {
      jump: (alg) => void calls.push(`jump ${alg}`),
      turn: (move) => void calls.push(`turn ${move}`),
      play: (setup, alg) => void calls.push(`play ${setup} | ${alg}`),
      stop: () => {},
    };
    const video = options.video === undefined ? "blob:solve-4" : options.video;
    const solve = current(video === null ? null : -500);
    const { container } = show(solve, [solve], {
      video,
      algorithms: options.algorithms ?? null,
      showCube: () => view,
    });
    return { calls, video: container.querySelector("video") };
  }

  it("replays the solve beside the video, held as it was when the timer started, turning with each move", () => {
    const { calls, video } = solveCube();
    expect(screen.getByRole("img", { name: "Solve cube" })).toBeInTheDocument();
    video!.currentTime = 0.5 + 0.45;
    fireEvent.timeUpdate(video!);
    video!.currentTime = 0.5 + 9;
    fireEvent.timeUpdate(video!);
    expect(calls).toEqual(["jump F2 D L' x2", "turn D", ...`R U' R' ${SUNE}`.split(" ").map((m) => `turn ${m}`)]);
  });

  it("hides the video with its own button, and shows it again", () => {
    const { video } = solveCube();
    expect(screen.queryByRole("button", { name: "Bigger cube" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Hide video" }));
    expect(video).not.toBeVisible();
    expect(screen.getByRole("img", { name: "Solve cube" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show video" }));
    expect(video).toBeVisible();
  });

  it("hides the cube with its own button, keeps it playing, and shows it where the solve is", () => {
    const { calls, video } = solveCube();
    fireEvent.click(screen.getByRole("button", { name: "Hide cube" }));
    expect(screen.queryByRole("img", { name: "Solve cube" })).toBeNull();
    expect(video).toBeVisible();
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    video!.currentTime = 0.5 + 0.45;
    fireEvent.timeUpdate(video!);
    fireEvent.click(screen.getByRole("button", { name: "Show cube" }));
    expect(screen.getByRole("img", { name: "Solve cube" })).toBeVisible();
    expect(calls.at(-1)).toBe("jump F2 D L' x2 D");
  });

  it("offers no Hide video button when the solve has no video", () => {
    show(record(4, [step("cross", 0, 400, 2000)], { moves: [{ move: "D", at: 450 }] }));
    expect(screen.getByRole("button", { name: "Hide cube" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide video" })).toBeNull();
  });

  it("plays the solve from the start of a step when its row is picked", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const { video } = solveCube();
    fireEvent.click(screen.getByRole("button", { name: "Watch Pair 1" }));
    expect(video!.currentTime).toBeCloseTo(0.9, 3);
    expect(play).toHaveBeenCalledTimes(1);
  });

  it("plays J Perm's algorithm for a step's case on the same cube, last layer on top", () => {
    const { calls } = solveCube({ algorithms: new Map([["OLL 27", SUNE]]) });
    fireEvent.click(within(rowOf(/^OLL 27/)).getByRole("button", { name: "Play J Perm's algorithm" }));
    expect(calls.at(-1)).toBe(`play z2 R U2 R' U' R U' R' | ${SUNE}`);
    expect(within(rowOf(/^OLL 27/)).getByText(SUNE)).toBeInTheDocument();
  });

  it("plays the solve on the cube without a video, from the playhead", () => {
    vi.useFakeTimers();
    try {
      const { calls } = solveCube({ video: null });
      fireEvent.click(screen.getByRole("button", { name: "Play" }));
      for (let i = 0; i < 200; i++) act(() => void vi.advanceTimersByTime(16));
      expect(calls).toEqual(["jump F2 D L' x2", "turn D", "turn R", "turn U'", "turn R'"]);
      expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("goes back to the solve when the video is played after J Perm's algorithm", () => {
    const { calls, video } = solveCube({ algorithms: new Map([["OLL 27", SUNE]]) });
    fireEvent.click(within(rowOf(/^OLL 27/)).getByRole("button", { name: "Play J Perm's algorithm" }));
    fireEvent.play(video!);
    video!.currentTime = 0.5 + 0.45;
    fireEvent.timeUpdate(video!);
    expect(calls.filter((c) => c.startsWith("play"))).toHaveLength(1);
    expect(calls.slice(-2)).toEqual(["jump F2 D L' x2", "turn D"]);
  });

  it("keeps playing from a step picked while the solve plays without a video", () => {
    vi.useFakeTimers();
    try {
      const { calls } = solveCube({ video: null });
      fireEvent.click(screen.getByRole("button", { name: "Play" }));
      for (let i = 0; i < 30; i++) act(() => void vi.advanceTimersByTime(16));
      fireEvent.click(within(rowOf(/^OLL 27/)).getByRole("button", { name: /^Watch/ }));
      for (let i = 0; i < 3; i++) act(() => void vi.advanceTimersByTime(16));
      expect(calls.at(-1)).toBe("turn R'");
      expect(calls.filter((c) => c.startsWith("jump"))).toEqual(["jump F2 D L' x2"]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts no cube in the step rows", () => {
    solveCube({ algorithms: new Map([["OLL 27", SUNE]]) });
    for (const row of rows()) expect(within(row).queryByRole("img")).toBeNull();
  });
});

describe("a solve that did not start from its scramble", () => {
  const NOTE = "The cube did not match this scramble";

  it("says so, and replays the cube from where it really started", () => {
    const jump = vi.fn<CubeView["jump"]>();
    const view = { jump, turn: () => {}, play: () => {}, stop: () => {} };
    const current = { ...record(4, [step("cross", 0, 400, 2000)]), start: "R U2" };
    show(current, [current], { showCube: () => view });
    expect(screen.getByRole("note")).toHaveTextContent(NOTE);
    expect(JSON.stringify(jump.mock.calls)).toContain("R U2");
    expect(JSON.stringify(jump.mock.calls)).not.toContain("F2 D L'");
  });

  it("says nothing when the scramble was right", () => {
    show(record(4, [step("cross", 0, 400, 2000)]));
    expect(screen.queryByText(new RegExp(NOTE))).toBeNull();
  });
});

describe("a solve that could not be analysed", () => {
  const failed = (read: AnalysisRecord["read"]): AnalysisRecord => ({
    ...record(9, []),
    ms: 10_000,
    outcome: "failed",
    reason: "The cube was not seen during the solve.",
    read,
  });

  it("says why, and how much the camera gave", () => {
    show(failed({ seconds: 10, frames: 300, read: 300, seen: 12, longestGapMs: 40 }), [], { onReadings: null });
    const note = screen.getByRole("status", { name: "Not analysed" });
    expect(note).toHaveTextContent("The cube was not seen during the solve.");
    expect(note).toHaveTextContent(
      "The camera gave 300 frames in 10.0 s (30 a second). The reader read 300 of them and saw the cube in 12.",
    );
    expect(note).toHaveTextContent("The cube was out of view or too small");
    expect(within(note).queryByRole("button", { name: "Download readings" })).toBeNull();
  });

  it("blames a slow camera when frames were few, and a stall when frames stopped", () => {
    show(failed({ seconds: 10, frames: 150, read: 150, seen: 150, longestGapMs: 1200 }), [], { onReadings: null });
    const note = screen.getByRole("status", { name: "Not analysed" });
    expect(note).toHaveTextContent("fewer than 25 frames a second");
    expect(note).toHaveTextContent("The camera stopped for 1.2 s");
    expect(note).not.toHaveTextContent("out of view");
  });

  it("says the reader skipped frames on a busy computer, not that the cube was out of view", () => {
    show(failed({ seconds: 10, frames: 600, read: 290, seen: 285, longestGapMs: 30 }), [], { onReadings: null });
    const note = screen.getByRole("status", { name: "Not analysed" });
    expect(note).toHaveTextContent("The reader read 290 of them and saw the cube in 285.");
    expect(note).toHaveTextContent("The reader skipped 310 of the camera's frames because the computer was busy");
    expect(note).not.toHaveTextContent("out of view");
  });

  it("offers the readings to download", () => {
    const onReadings = vi.fn<() => void>();
    show(failed({ seconds: 10, frames: 600, read: 600, seen: 590, longestGapMs: 20 }), [], { onReadings });
    fireEvent.click(screen.getByRole("button", { name: "Download readings" }));
    expect(onReadings).toHaveBeenCalledOnce();
  });

  it("still says why for a failure saved before the counts were kept", () => {
    show(failed(null), [], { onReadings: null });
    expect(screen.getByRole("status", { name: "Not analysed" })).toHaveTextContent(
      "The cube was not seen during the solve.",
    );
  });
});
