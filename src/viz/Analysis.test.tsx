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
  options: { moves?: MoveEvent[]; videoStart?: number | null; solveStart?: number; hold?: string[] } = {},
): AnalysisRecord => ({
  id,
  solveStart: options.solveStart ?? 1_000_000 + id * 60_000,
  inspectionStart: null,
  ms: steps.at(-1)?.end ?? 0,
  penalty: "OK",
  videoStart: options.videoStart ?? null,
  outcome: "full",
  colour: "U",
  hold: options.hold ?? [],
  reason: null,
  read: null,
  moves: options.moves ?? [],
  steps,
});

const oneLook = (id: number, pll: StepRecord, extra: StepRecord[] = []) =>
  record(id, [step("cross", 0, 400, 2000), ...extra, pll]);

function fakeCube() {
  const calls: string[] = [];
  const view: CubeView = {
    jump: (alg) => void calls.push(`jump ${alg}`),
    turn: (move) => void calls.push(`turn ${move}`),
    play: (setup, alg) => void calls.push(`play ${setup} | ${alg}`),
    stop: () => {},
  };
  return { calls, show: () => view };
}

const quietCube = () => ({ jump: () => {}, turn: () => {}, play: () => {}, stop: () => {} });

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
      showCube={quietCube}
      {...more}
    />,
  );
}

const box = (title: string) => screen.getByRole("button", { name: new RegExp(`^${title} [\\d.]+ s$`) });
const panel = () => screen.getByRole("region", { name: "Picked step" });
const heading = () => within(panel()).getByRole("heading").textContent;
const fact = (term: string) => within(panel()).getByText(term, { selector: "dt" }).nextElementSibling?.textContent;
const averagesShown = () => Array.from(panel().querySelectorAll(".cm-step-average"), (line) => line.textContent);
const chips = () => within(screen.getByRole("group", { name: "Fix first" })).getAllByRole("button");
const list = (name: string) => screen.getByRole("region", { name });
const items = (name: string) =>
  within(list(name))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

const at = (move: string, time: number): MoveEvent => ({ move, at: time });
const timed = (moves: string, times: number[]) => moves.split(" ").map((move, i) => at(move, times[i]!));

const SOLVE = record(
  7,
  [
    step("cross", 0, 600, 1000),
    step("pair 1", 1000, 1200, 2800, "F2L 3"),
    step("pair 2", 2800, 3140, 3540),
    step("oll", 3540, 3990, 4590, "OLL 27"),
    step("pll", 4590, 5390, 5690, "PLL T"),
  ],
  {
    hold: ["x2"],
    moves: [
      ...timed("D R F", [600, 800, 1000]),
      ...timed("U' U' U' R R' U y' R' U' R", [1200, 1400, 2100, 2200, 2300, 2400, 2500, 2600, 2700, 2800]),
      ...timed("U R U'", [3140, 3340, 3540]),
      ...timed(SUNE, [3990, 4090, 4190, 4290, 4390, 4490, 4590]),
      ...timed("R U R' U'", [5390, 5490, 5590, 5690]),
    ],
  },
);
const ALGS = new Map([
  ["F2L 3", "F' U' F"],
  ["OLL 27", SUNE],
]);

describe("the picked step", () => {
  it("opens on the step that cost the most time, and says what happened in it", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    expect(box("Pair 1")).toHaveAttribute("aria-pressed", "true");
    expect(box("Cross")).toHaveAttribute("aria-pressed", "false");
    expect(heading()).toBe("Pair 1 F2L 3 1.80");
    expect(fact("Look")).toBe("0.20");
    expect(fact("Turning")).toBe("1.60 · 9 turns, 1 rotation");
    expect(fact("Held still")).toBe("0.70 before the third U'");
    expect(fact("Undone")).toBe("U' U' U' is one U · R R' cancel");
    expect(fact("You")).toBe("U' U' U' R R' U y' R' U' R");
    expect(fact("J Perm")).toBe("F' U' F");
    expect(panel()).toHaveTextContent("At your pace: 0.5 instead of 1.6, 1.1 s faster");
  });

  it("says when a step had no stillness and no undone turns, and leaves J Perm out when his list has no algorithm", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    fireEvent.click(box("PLL"));
    expect(heading()).toBe("PLL T perm 1.10");
    expect(fact("Turning")).toBe("0.30 · 4 turns");
    expect(fact("Held still")).toBe("none");
    expect(fact("Undone")).toBe("none");
    expect(within(panel()).queryByText("J Perm")).toBeNull();
    expect(panel()).not.toHaveTextContent("At your pace");
  });

  it("names a stillness before a move the step makes once without counting", () => {
    show(record(8, [step("cross", 0, 100, 1400)], { moves: timed("D R F", [100, 300, 1400]) }));
    expect(fact("Held still")).toBe("1.10 before F");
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
    const titles = ["Cross", "OLL edges", "OLL", "PLL corners", "PLL"].map((title) => {
      fireEvent.click(box(title));
      return heading()!.replace(/ [\d.]+$/, "");
    });
    expect(titles).toEqual([
      "Cross",
      "OLL edges (line)",
      "OLL corners 26",
      "PLL corners (adjacent)",
      "PLL edges (Ua perm)",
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
    fireEvent.click(box("PLL"));
    expect(averagesShown()).toEqual(["average: look: 0.90, turn 1.60 (2 solves)"]);
  });

  it("counts a case solved in any pair slot, and averages every earlier cross", () => {
    const current = record(4, [step("cross", 0, 400, 2000), step("pair 1", 2000, 2500, 3500, "F2L 12")]);
    const earlier = record(1, [step("cross", 0, 600, 2600), step("pair 3", 5000, 5300, 6300, "F2L 12")]);
    show(current, [earlier, current]);
    fireEvent.click(box("Cross"));
    expect(averagesShown()).toEqual(["average: look: 0.60, turn 2.00 (1 solve)"]);
    fireEvent.click(box("Pair 1"));
    expect(averagesShown()).toEqual(["average: look: 0.30, turn 1.00 (1 solve)"]);
  });

  it("shows no average for a case with no earlier solves", () => {
    const current = oneLook(4, step("pll", 20000, 20900, 22700, "PLL T"));
    show(current, [current, oneLook(9, step("pll", 9000, 10000, 11000, "PLL T"))]);
    fireEvent.click(box("PLL"));
    expect(averagesShown()).toEqual([]);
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
    fireEvent.click(box("OLL edges"));
    expect(averagesShown()).toEqual(["one-look OLL 45 average: look: 0.70, turn 1.10 (1 solve)"]);
    fireEvent.click(box("PLL corners"));
    expect(averagesShown()).toEqual(["one-look PLL T perm average: look: 0.80, turn 1.60 (1 solve)"]);
    fireEvent.click(box("OLL"));
    expect(averagesShown()).toEqual([]);
  });

  it("opens the next solve on its own costliest step", () => {
    const { rerender } = show(SOLVE, [SOLVE], { algorithms: ALGS });
    fireEvent.click(box("Cross"));
    const slowCross = record(9, [step("cross", 0, 2000, 2400), step("pll", 2400, 2700, 3400)], {
      moves: timed("D R U", [2000, 2400, 3400]),
    });
    rerender(
      <Analysis
        record={slowCross}
        history={[slowCross]}
        scramble="F2 D L'"
        video={null}
        algorithms={null}
        showCube={quietCube}
      />,
    );
    expect(box("Cross")).toHaveAttribute("aria-pressed", "true");
    expect(heading()).toBe("Cross 2.40");
  });
});

describe("pace and where the time went", () => {
  it("gives the solve's turns a second and its rotations", () => {
    show(SOLVE);
    expect(screen.getByText("turns a second")).toHaveTextContent(/^4\.6 turns a second$/);
    expect(screen.getByText("rotation")).toHaveTextContent(/^1 rotation$/);
  });

  it("puts up to three steps first, most costly first, then the stillness and the undone turns", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    expect(chips().map((chip) => chip.textContent)).toEqual([
      "Pair 1 \u22121.1 s",
      "PLL \u22120.5 s",
      "Cross \u22120.3 s",
      "Holding still 2.1 s",
      "Undone turns 4",
    ]);
    expect(chips()[0]).toHaveAttribute("aria-pressed", "true");
  });

  it("picks a step from its chip", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    fireEvent.click(chips()[1]!);
    expect(heading()).toBe("PLL T perm 1.10");
    expect(box("PLL")).toHaveAttribute("aria-pressed", "true");
    expect(chips()[1]).toHaveAttribute("aria-pressed", "true");
  });

  it("leaves out chips that would read nothing", () => {
    const smooth = record(5, [step("cross", 0, 300, 900), step("pair 1", 900, 1100, 1500)], {
      moves: timed("D R F U R U' R'", [300, 500, 900, 1100, 1300, 1400, 1500]),
    });
    show(smooth);
    expect(screen.queryByRole("group", { name: "Fix first" })).toBeNull();
    expect(within(list("Holding still")).getByText("none")).toBeInTheDocument();
  });

  it("brings the list a stillness or undone-turns chip names into view", () => {
    const scrolled: Element[] = [];
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      scrolled.push(this);
    };
    try {
      show(SOLVE, [SOLVE], { algorithms: ALGS });
      fireEvent.click(screen.getByRole("button", { name: "Holding still 2.1 s" }));
      fireEvent.click(screen.getByRole("button", { name: "Undone turns 4" }));
      expect(scrolled).toEqual([list("Holding still"), list("Turns that undid each other")]);
    } finally {
      Element.prototype.scrollIntoView = before;
    }
  });

  it("lists each stillness longest first, and each run of turns that undid each other", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    expect(within(list("Holding still")).getByRole("heading")).toHaveTextContent("Holding still 2.1 s");
    expect(items("Holding still")).toEqual([
      "0.80 Start of PLL",
      "0.70 Pair 1, before the third U'",
      "0.60 Start of Cross",
    ]);
    expect(within(list("Turns that undid each other")).getByRole("heading")).toHaveTextContent(
      "Turns that undid each other 4",
    );
    expect(items("Turns that undid each other")).toEqual(["Pair 1 U' U' U' is one U", "Pair 1 R R' cancel"]);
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

  it("draws a tick per move, a line where each step starts, and shades the picked step up to the next line", () => {
    const { svg } = graph();
    expect(within(svg).getAllByTestId("move")).toHaveLength(moves.length);
    const edges = svg.querySelectorAll("[data-edge]");
    expect(edges).toHaveLength(1);
    const band = () => {
      const shaded = within(svg).getByTestId("picked");
      const left = Number(shaded.getAttribute("x"));
      return [left, left + Number(shaded.getAttribute("width"))];
    };
    expect(band()[0]).toBeCloseTo(xOf(edges[0]!), 3);
    fireEvent.click(box("Cross"));
    expect(band()[1]).toBeCloseTo(xOf(edges[0]!), 3);
  });

  it("marks each stillness along the top, as long as it lasted, and the solve's average turns a second", () => {
    const { svg } = graph();
    const widths = within(svg)
      .getAllByTestId("pause")
      .map((mark) => Number(mark.getAttribute("width")));
    expect(widths).toHaveLength(2);
    expect(widths[0]! / widths[1]!).toBeCloseTo(500 / 1300, 3);
    const lineAt = (label: string) =>
      Number(
        within(svg).getByText(label, { selector: "text" }).parentElement!.querySelector("line")!.getAttribute("y1"),
      );
    const average = Number(within(svg).getByTestId("average").getAttribute("y1"));
    expect(screen.getByText("turns a second")).toHaveTextContent("3.9 turns a second");
    expect(average).toBeGreaterThan(lineAt("4"));
    expect(average).toBeLessThan(lineAt("2"));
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
    const time = Number(svg.getAttribute("aria-valuenow"));
    expect(time).toBeGreaterThan(1);
    expect(video!.currentTime).toBeCloseTo(time + 0.5, 2);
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

  it("picks a step from its box and takes the video to the step's start without playing it", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const { svg, video } = graph(solve(-500));
    fireEvent.click(box("Cross"));
    expect(box("Cross")).toHaveAttribute("aria-pressed", "true");
    expect(video!.currentTime).toBeCloseTo(0.5, 3);
    expect(svg).toHaveAttribute("aria-valuenow", "0");
    expect(play).not.toHaveBeenCalled();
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
  const current = (videoStart: number | null) =>
    record(
      4,
      [step("cross", 0, 400, 400), step("pair 1", 400, 2500, 2900, "F2L 1"), step("oll", 2900, 5000, 5600, "OLL 27")],
      { moves, videoStart, hold: ["x2"] },
    );

  function solveCube(
    options: { video?: string | null; algorithms?: ReadonlyMap<string, string>; onDownloadVideo?: () => void } = {},
  ) {
    const { calls, show: showCube } = fakeCube();
    const video = options.video === undefined ? "blob:solve-4" : options.video;
    const solve = current(video === null ? null : -500);
    const { container } = show(solve, [solve], {
      video,
      algorithms: options.algorithms ?? null,
      showCube,
      onDownloadVideo: options.onDownloadVideo ?? null,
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

  const whole = () => screen.getByRole("button", { name: "Whole solve" });
  const turned = (calls: string[]) => calls.filter((c) => c.startsWith("turn")).map((c) => c.slice(5));
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

  describe("without a video", () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("replays the whole solve on the cube at the speed it was solved", () => {
      const { calls } = solveCube({ video: null });
      fireEvent.click(whole());
      expect(whole()).toHaveAttribute("aria-pressed", "true");
      wait(450);
      expect(turned(calls)).toEqual(["D"]);
      wait(2300);
      expect(turned(calls)).toEqual(["D", "R", "U'"]);
      wait(3000);
      expect(turned(calls)).toEqual(["D", ..."R U' R'".split(" "), ...SUNE.split(" ")]);
      expect(whole()).toHaveAttribute("aria-pressed", "false");
    });

    it("pauses where it is, and goes on from there", () => {
      const { calls } = solveCube({ video: null });
      fireEvent.click(whole());
      wait(450);
      fireEvent.click(whole());
      expect(whole()).toHaveAttribute("aria-pressed", "false");
      wait(3000);
      expect(turned(calls)).toEqual(["D"]);
      fireEvent.click(whole());
      wait(2100);
      expect(turned(calls)).toEqual(["D", "R"]);
    });

    it("starts again from the scramble once it has reached the end", () => {
      const { calls } = solveCube({ video: null });
      fireEvent.click(whole());
      wait(6000);
      fireEvent.click(whole());
      expect(calls.at(-1)).toBe("jump F2 D L' x2");
      wait(450);
      expect(calls.at(-1)).toBe("turn D");
    });

    it("goes on from a time picked on the graph", () => {
      const { calls } = solveCube({ video: null });
      fireEvent.click(whole());
      wait(100);
      fireEvent.click(box("Pair 1"));
      expect(calls.at(-1)).toBe("turn D");
      wait(2150);
      expect(calls.at(-1)).toBe("turn R");
      expect(whole()).toHaveAttribute("aria-pressed", "true");
    });

    it("stops when a step is played on its own", () => {
      const { calls } = solveCube({ video: null });
      fireEvent.click(whole());
      wait(450);
      fireEvent.click(screen.getByRole("button", { name: "Yours" }));
      expect(whole()).toHaveAttribute("aria-pressed", "false");
      wait(3000);
      expect(turned(calls)).toEqual(["D"]);
    });
  });

  it("plays the video from the whole-solve button, so the cube and the video stay together", () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    const { video } = solveCube();
    fireEvent.click(whole());
    expect(play).toHaveBeenCalledOnce();
    fireEvent.play(video!);
    expect(whole()).toHaveAttribute("aria-pressed", "true");
    Object.defineProperty(video!, "paused", { configurable: true, value: false });
    fireEvent.click(whole());
    expect(pause).toHaveBeenCalledOnce();
    fireEvent.pause(video!);
    expect(whole()).toHaveAttribute("aria-pressed", "false");
  });

  it("hides the video with a button under it, and shows it again", () => {
    const { video } = solveCube();
    fireEvent.click(within(video!.parentElement!).getByRole("button", { name: "Hide video" }));
    expect(video).not.toBeVisible();
    expect(screen.getByRole("img", { name: "Solve cube" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Show video" }));
    expect(video).toBeVisible();
  });

  it("downloads the video from a button under it", () => {
    const onDownloadVideo = vi.fn<() => void>();
    const { video } = solveCube({ onDownloadVideo });
    fireEvent.click(within(video!.parentElement!).getByRole("button", { name: "Download video" }));
    expect(onDownloadVideo).toHaveBeenCalledOnce();
  });

  it("hides the cube with its own button, and shows it where the solve is", () => {
    const { calls, video } = solveCube();
    fireEvent.click(screen.getByRole("button", { name: "Hide cube" }));
    expect(screen.queryByRole("img", { name: "Solve cube" })).toBeNull();
    expect(video).toBeVisible();
    video!.currentTime = 0.5 + 0.45;
    fireEvent.timeUpdate(video!);
    fireEvent.click(screen.getByRole("button", { name: "Show cube" }));
    expect(screen.getByRole("img", { name: "Solve cube" })).toBeVisible();
    expect(calls.at(-1)).toBe("jump F2 D L' x2 D");
  });

  it("offers no video buttons when the solve has no video", () => {
    solveCube({ video: null });
    expect(screen.getByRole("button", { name: "Hide cube" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Hide video" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download video" })).toBeNull();
  });

  it("plays the picked step's own moves from where the cube was when the step began", () => {
    const { calls } = solveCube();
    fireEvent.click(box("Pair 1"));
    fireEvent.click(screen.getByRole("button", { name: "Yours" }));
    expect(calls.at(-1)).toBe("play F2 D L' x2 D | R U' R'");
    expect(screen.getByRole("button", { name: "Yours" })).toHaveAttribute("aria-pressed", "true");
  });

  it("plays J Perm's algorithm for the picked step's case on the same cube, last layer on top", () => {
    const { calls } = solveCube({ algorithms: new Map([["OLL 27", SUNE]]) });
    expect(heading()).toMatch(/^OLL 27/);
    fireEvent.click(screen.getByRole("button", { name: "J Perm's" }));
    expect(calls.at(-1)).toBe(`play z2 R U2 R' U' R U' R' | ${SUNE}`);
    expect(screen.getByRole("button", { name: "J Perm's" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Yours" })).toHaveAttribute("aria-pressed", "false");
  });

  it("offers J Perm's only when his list has an algorithm for the step", () => {
    solveCube({ algorithms: new Map([["OLL 27", SUNE]]) });
    fireEvent.click(box("Pair 1"));
    expect(screen.getByRole("button", { name: "J Perm's" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Yours" })).toBeEnabled();
  });

  it("goes back to the solve when the video is played after J Perm's algorithm", () => {
    const { calls, video } = solveCube({ algorithms: new Map([["OLL 27", SUNE]]) });
    fireEvent.click(screen.getByRole("button", { name: "J Perm's" }));
    fireEvent.play(video!);
    video!.currentTime = 0.5 + 0.45;
    fireEvent.timeUpdate(video!);
    expect(calls.filter((c) => c.startsWith("play"))).toHaveLength(1);
    expect(calls.slice(-2)).toEqual(["jump F2 D L' x2", "turn D"]);
    expect(screen.getByRole("button", { name: "J Perm's" })).toHaveAttribute("aria-pressed", "false");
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

  it("replays your own moves for a step from where it really started", () => {
    const { calls, show: showCube } = fakeCube();
    const moves = [{ at: 400, move: "D" as const }];
    const current = { ...record(4, [step("cross", 0, 400, 2000)], { moves }), start: "R U2" };
    show(current, [current], { showCube });
    fireEvent.click(screen.getByRole("button", { name: "Yours" }));
    expect(calls.at(-1)).toBe("play R U2 | D");
  });

  it("starts the cube from the scramble once that was edited, and drops the note", () => {
    const jump = vi.fn<CubeView["jump"]>();
    const view = { jump, turn: () => {}, play: () => {}, stop: () => {} };
    const current = { ...record(4, [step("cross", 0, 400, 2000)]), start: "R U2" };
    show(current, [current], { showCube: () => view, scramble: "B2", edited: true });
    expect(screen.queryByText(new RegExp(NOTE))).toBeNull();
    expect(JSON.stringify(jump.mock.calls)).toContain("B2");
    expect(JSON.stringify(jump.mock.calls)).not.toContain("R U2");
  });

  it("says nothing when the scramble was right", () => {
    show(record(4, [step("cross", 0, 400, 2000)]));
    expect(screen.queryByText(new RegExp(NOTE))).toBeNull();
  });
});

describe("a solve with the cube covered part of the way", () => {
  it("says when the cube was not seen", () => {
    const gaps = [
      { from: 7_310, to: 8_480 },
      { from: 12_000, to: 13_040 },
    ];
    show({ ...record(4, [step("cross", 0, 400, 2000)]), gaps });
    expect(screen.getByRole("note")).toHaveTextContent("Not seen: 7.3 to 8.5 s, 12.0 to 13.0 s");
  });

  it("breaks the speed line where the cube was not seen", () => {
    const moves = [500, 1000, 2500, 4000].map((at) => ({ at, move: "D" as const }));
    const whole = record(4, [step("cross", 0, 500, 4500)], { moves });
    const line = () => document.querySelector(".cm-speed")!.getAttribute("d")!;
    const { unmount } = show(whole);
    expect(line().match(/M/g)).toHaveLength(1);
    unmount();
    show({ ...whole, gaps: [{ from: 2000, to: 3000 }] });
    expect(line().match(/M/g)).toHaveLength(2);
  });

  it("says nothing when the cube was seen all the way", () => {
    show(record(4, [step("cross", 0, 400, 2000)]));
    expect(screen.queryByText(/Not seen/)).toBeNull();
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
