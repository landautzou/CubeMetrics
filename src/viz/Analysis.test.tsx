import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Analysis } from "./Analysis";
import type { ReplayView, Shades } from "../cube/view";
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
  options: Partial<Pick<AnalysisRecord, "moves" | "videoStart" | "solveStart" | "hold">> = {},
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
  let [setup, turns, turn]: [string, readonly string[], number] = ["", [], 0];
  const turnedBack = vi.fn<() => void>();
  let shades: Shades = new Map();
  const view: ReplayView = {
    load: (from, all) => void ([setup, turns] = [from, all]),
    shade: (wanted) => void (shades = wanted),
    at: (at) => void (turn = at),
    turnBack: turnedBack,
    stop: () => {},
  };
  return {
    show: () => view,
    turnedBack,
    turn: () => turn,
    shades: () => shades,
    cube: () => [setup, ...turns.slice(0, Math.floor(turn + 1e-6))].join(" "),
  };
}

const quietCube = () => ({ load: () => {}, shade: () => {}, at: () => {}, turnBack: () => {}, stop: () => {} });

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
      penalty={current.penalty}
      video={null}
      algorithms={null}
      movesFor={(key) => more.algorithms?.get(key) ?? null}
      showReplay={quietCube}
      tps={5}
      onTps={() => {}}
      {...more}
    />,
  );
}

const box = (title: string) => screen.getByRole("button", { name: new RegExp(`^${title} [\\d.]+ s$`) });
const panel = () => screen.getByRole("region", { name: "Picked step" });
const heading = () => within(panel()).getByRole("heading").textContent;
const fact = (term: string) => within(panel()).getByText(term, { selector: "dt" }).nextElementSibling?.textContent;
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
    expect(fact("Recognition")).toBe("0.20");
    expect(fact("Turning")).toBe("1.60, 9 turns, 5.0 TPS");
    expect(fact("Idle")).toBe("0.70 before the third U'");
    expect(fact("Unnecessary")).toBe("U' U' U' is one U, R R' cancel");
    expect(fact("Yours")).toBe("U' U' U' R R' U y' R' U' R");
    expect(fact("Better")).toBe("F' U' F");
  });

  it("says when a step had no idle time, no unnecessary moves and nothing better", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    fireEvent.click(box("PLL"));
    expect(heading()).toBe("PLL T perm 1.10");
    expect(fact("Turning")).toBe("0.30, 4 turns, 10.0 TPS");
    expect(fact("Idle")).toBe("none");
    expect(fact("Unnecessary")).toBe("none");
    expect(fact("Better")).toBe("none");
  });

  it("names an idle stretch before a move the step makes once without counting", () => {
    show(record(8, [step("cross", 0, 100, 1400)], { moves: timed("D R F", [100, 300, 1400]) }));
    expect(fact("Idle")).toBe("1.10 before F");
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
    expect(fact("Average of 2")).toBe("0.90 recognition, 1.60 turning");
  });

  it("counts a case solved in any pair slot, and averages every earlier cross", () => {
    const current = record(4, [step("cross", 0, 400, 2000), step("pair 1", 2000, 2500, 3500, "F2L 12")]);
    const earlier = record(1, [step("cross", 0, 600, 2600), step("pair 3", 5000, 5300, 6300, "F2L 12")]);
    show(current, [earlier, current]);
    fireEvent.click(box("Cross"));
    expect(fact("Average of 1")).toBe("0.60 recognition, 2.00 turning");
    fireEvent.click(box("Pair 1"));
    expect(fact("Average of 1")).toBe("0.30 recognition, 1.00 turning");
  });

  it("shows no average for a case with no earlier solves", () => {
    const current = oneLook(4, step("pll", 20000, 20900, 22700, "PLL T"));
    show(current, [current, oneLook(9, step("pll", 9000, 10000, 11000, "PLL T"))]);
    fireEvent.click(box("PLL"));
    expect(within(panel()).queryByText(/^Average/)).toBeNull();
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
    expect(fact("One-look")).toBe("OLL 45: 0.70 recognition, 1.10 turning, 1 solve");
    fireEvent.click(box("PLL corners"));
    expect(fact("One-look")).toBe("PLL T perm: 0.80 recognition, 1.60 turning, 1 solve");
    fireEvent.click(box("OLL"));
    expect(within(panel()).queryByText("One-look")).toBeNull();
  });
});

describe("pace and where the time went", () => {
  it("gives the solve's turns a second and its rotations", () => {
    show(SOLVE);
    expect(screen.getByText("4.9 TPS, 1 rotation")).toBeInTheDocument();
  });

  it("puts up to three steps first, most costly first, and nothing else", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    expect(chips().map((chip) => chip.textContent)).toEqual([
      "Pair 1 \u22121.1 s",
      "PLL \u22120.5 s",
      "Cross \u22120.3 s",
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

  it("says nothing to fix first when no step cost anything", () => {
    const smooth = record(5, [step("cross", 0, 300, 900), step("pair 1", 900, 1100, 1500)], {
      moves: timed("D R F U R U' R'", [300, 500, 900, 1100, 1300, 1400, 1500]),
    });
    show(smooth);
    expect(screen.queryByText("Fix first")).toBeNull();
    expect(within(list("Idle")).getByText("none")).toBeInTheDocument();
    expect(within(list("Unnecessary moves")).getByText("none")).toBeInTheDocument();
  });

  it("lists each idle stretch longest first, and each run of unnecessary moves", () => {
    show(SOLVE, [SOLVE], { algorithms: ALGS });
    expect(within(list("Idle")).getByRole("heading")).toHaveTextContent("Idle 2.1 s");
    expect(items("Idle")).toEqual(["0.80 Start of PLL", "0.70 Pair 1, before the third U'", "0.60 Start of Cross"]);
    expect(within(list("Unnecessary moves")).getByRole("heading")).toHaveTextContent("Unnecessary moves 4");
    expect(items("Unnecessary moves")).toEqual(["Pair 1 U' U' U' is one U", "Pair 1 R R' cancel"]);
  });
});

const PAIR = "R U' R'";
const REPLAYED = record(
  4,
  [step("cross", 0, 400, 400), step("pair 1", 400, 2500, 2900, "F2L 1"), step("oll", 2900, 5000, 5600, "OLL 27")],
  {
    hold: ["x2"],
    videoStart: -500,
    moves: [
      at("D", 400),
      ...timed(PAIR, [2500, 2700, 2900]),
      ...timed(SUNE, [5000, 5100, 5200, 5300, 5400, 5500, 5600]),
    ],
  },
);
const BUFFER = 300;
const TURN = 150;
const SUNE_BEFORE = "x2 R U2 R' U' R U' R'";
const SUNE_TURNS = "R U R' U R U U R'";

function slowed(from: AnalysisRecord, tps: number) {
  const turns = from.moves.length;
  const scale = (turns * 1000) / tps / from.steps.at(-1)!.end;
  return {
    ms: from.ms * scale,
    moves: from.moves.map((event) => ({ ...event, at: event.at * scale })),
    steps: from.steps.map((s) => ({ ...s, start: s.start * scale, first: s.first * scale, end: s.end * scale })),
  };
}

const yours = () => screen.getByRole("button", { name: "Yours" });
const better = () => screen.getByRole("button", { name: "Better" });
const play = () => screen.getByRole("button", { name: /^(Play|Pause)$/ });
const cubeBox = () => screen.getByRole("button", { name: "Turn the cube back" });
const place = () => screen.getByRole("slider", { name: "Move through the solve" });
const SLICE = 10;
const wait = (ms: number) => {
  for (let passed = 0; passed < ms; passed += SLICE) act(() => vi.advanceTimersByTime(SLICE));
};

describe("playing the solve on the cube", () => {
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout", "clearTimeout"],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function replay(more: Partial<Parameters<typeof Analysis>[0]> = {}, current = REPLAYED) {
    const { show: showReplay, ...cube } = fakeCube();
    const { container } = show(current, [current], { showReplay, ...more });
    return { ...cube, container };
  }
  const BEFORE_PAIR = "F2 D L' x2 D";
  const BEFORE_OLL = `${BEFORE_PAIR} ${PAIR}`;

  it("shows a clicked step's starting position at once, waits 0.3 s, then plays from its first turn to the end", () => {
    const { cube } = replay();
    fireEvent.click(box("Pair 1"));
    expect(cube()).toBe(BEFORE_PAIR);
    expect(play()).toHaveAccessibleName("Pause");
    wait(BUFFER - 20);
    expect(cube()).toBe(BEFORE_PAIR);
    wait(TURN + 40);
    expect(cube()).toBe(`${BEFORE_PAIR} R`);
    wait(400);
    expect(cube()).toBe(BEFORE_OLL);
    wait(1900);
    expect(cube()).toBe(BEFORE_OLL);
    wait(1000);
    expect(cube()).toBe(`${BEFORE_OLL} ${SUNE_TURNS}`);
    expect(play()).toHaveAccessibleName("Play");
  });

  it("moves on to the next step as the solve plays", () => {
    replay();
    fireEvent.click(box("Pair 1"));
    wait(BUFFER + 100);
    expect(heading()).toMatch(/^Pair 1/);
    wait(1000);
    expect(heading()).toMatch(/^OLL/);
    expect(box("OLL")).toHaveAttribute("aria-pressed", "true");
  });

  it("pauses from the play button, and goes on from there 0.3 s after it is pressed again", () => {
    const { cube } = replay();
    fireEvent.click(box("Pair 1"));
    wait(BUFFER + TURN + 20);
    fireEvent.click(play());
    expect(play()).toHaveAccessibleName("Play");
    wait(3000);
    expect(cube()).toBe(`${BEFORE_PAIR} R`);
    fireEvent.click(play());
    wait(BUFFER - 20);
    expect(cube()).toBe(`${BEFORE_PAIR} R`);
    wait(220);
    expect(cube()).toBe(`${BEFORE_PAIR} R U'`);
  });

  it("turns the view back when the cube is clicked, but never after a drag, and never plays from it", () => {
    const { turnedBack } = replay();
    const drag = (...xs: number[]) => {
      fireEvent.pointerDown(cubeBox(), { clientX: 50, clientY: 50 });
      for (const clientX of xs) fireEvent.pointerMove(cubeBox(), { clientX, clientY: 50 });
      fireEvent.pointerUp(cubeBox(), { clientX: xs.at(-1), clientY: 50 });
    };
    drag(90);
    drag(90, 50);
    expect(turnedBack).not.toHaveBeenCalled();
    drag(51);
    expect(turnedBack).toHaveBeenCalledOnce();
    expect(play()).toHaveAccessibleName("Play");
  });

  it("plays only the step's better algorithm, at the chosen speed, and stops", () => {
    const { cube } = replay({ algorithms: new Map([["OLL 27", SUNE]]), tps: 2 });
    expect(heading()).toMatch(/^OLL 27/);
    fireEvent.click(better());
    expect(better()).toHaveAttribute("aria-pressed", "true");
    expect(yours()).toHaveAttribute("aria-pressed", "false");
    expect(cube()).toBe(SUNE_BEFORE);
    wait(BUFFER + 450);
    expect(cube()).toBe(`${SUNE_BEFORE} R`);
    wait(1000);
    expect(cube()).toBe(`${SUNE_BEFORE} R U R'`);
    wait(3000);
    expect(cube()).toBe(`${SUNE_BEFORE} ${SUNE_TURNS}`);
    expect(play()).toHaveAccessibleName("Play");
    fireEvent.click(play());
    expect(cube()).toBe(SUNE_BEFORE);
  });

  it("goes back to your own moves from the start of the step", () => {
    const { cube } = replay({ algorithms: new Map([["OLL 27", SUNE]]) });
    fireEvent.click(better());
    wait(1000);
    fireEvent.click(yours());
    expect(cube()).toBe(BEFORE_OLL);
    expect(yours()).toHaveAttribute("aria-pressed", "true");
  });

  describe("with a cross and pairs that can be followed", () => {
    const FOLLOWED: AnalysisRecord = {
      ...record(6, [step("cross", 0, 300, 600), step("pair 1", 600, 900, 1500), step("pair 2", 1500, 1800, 2400)], {
        moves: [
          ...timed("F D2", [300, 600]),
          ...timed("R U R'", [900, 1200, 1500]),
          ...timed("L' U' L", [1800, 2100, 2400]),
        ],
      }),
      colour: "D",
    };
    const scramble = "L' U L R U' R' D2 F'";
    const next = (shades: ReadonlyMap<string, string>) =>
      [...shades].filter(([, shade]) => shade === "next").map(([piece]) => piece);

    it("darkens the pair after the picked step, and moves on with the solve", () => {
      const { shades } = replay({ scramble }, FOLLOWED);
      fireEvent.click(box("Cross"));
      expect(next(shades()).sort()).toEqual(["RF", "RFD"]);
      fireEvent.click(box("Pair 1"));
      expect(next(shades()).sort()).toEqual(["FDL", "FL"]);
      wait(1500);
      expect(next(shades())).not.toContain("FL");
    });

    it("shows a cross of eight turns or fewer as Better, from the solve's own scramble", () => {
      const { cube } = replay({ scramble }, FOLLOWED);
      fireEvent.click(box("Cross"));
      fireEvent.click(better());
      expect(cube()).toBe(scramble);
      expect(screen.getByRole("region", { name: "Picked step" })).toHaveTextContent("BetterF D2");
    });
  });

  it("offers Better only when the step has something better", () => {
    replay({ algorithms: new Map([["OLL 27", SUNE]]) });
    fireEvent.click(better());
    fireEvent.click(box("Pair 1"));
    expect(better()).toBeDisabled();
    expect(yours()).toHaveAttribute("aria-pressed", "true");
  });

  it("opens on the step it was asked for with Better chosen, playing nothing until asked", () => {
    const { turn } = replay({ algorithms: new Map([["F2L 1", PAIR]]), opensOn: 1 });
    expect(heading()).toMatch(/^Pair 1/);
    expect(better()).toHaveAttribute("aria-pressed", "true");
    wait(5000);
    expect(turn()).toBe(0);
    fireEvent.click(play());
    wait(BUFFER + 50);
    expect(turn()).toBeGreaterThan(0);
  });

  it("opens on Yours when the step it was asked for has nothing better", () => {
    replay({ opensOn: 1 });
    expect(heading()).toMatch(/^Pair 1/);
    expect(yours()).toHaveAttribute("aria-pressed", "true");
  });

  describe("the speed", () => {
    const speed = (whose: "Yours" | "Better") => screen.getByRole("slider", { name: `Speed of ${whose}` });
    const OWN = 2;
    const SOLVED_AT_2 = { ...REPLAYED, ...slowed(REPLAYED, OWN) };

    it("starts Yours at the speed it was solved, and scales the whole solve, at once while it plays", () => {
      const { cube } = replay({}, SOLVED_AT_2);
      expect(speed("Yours")).toHaveValue(String(OWN));
      expect(screen.getByText("2.0 TPS", { selector: ".cm-tps span" })).toBeVisible();
      fireEvent.click(box("Pair 1"));
      const from = Number((place() as HTMLInputElement).value);
      const passed = (ms: number) => {
        const was = Number((place() as HTMLInputElement).value);
        wait(ms);
        return Number((place() as HTMLInputElement).value) - was;
      };
      wait(BUFFER);
      expect(from).toBeGreaterThan(0);
      expect(passed(100)).toBeCloseTo(100, -2);
      fireEvent.change(speed("Yours"), { target: { value: "8" } });
      expect(passed(100)).toBeCloseTo(400, -2);
      fireEvent.change(speed("Yours"), { target: { value: "1" } });
      expect(passed(100)).toBeCloseTo(50, -2);
      wait(20_000);
      expect(cube()).toBe(`${BEFORE_OLL} ${SUNE_TURNS}`);
    });

    it("snaps to the mark of the solve's own speed when dragged near it, but not from the keys", () => {
      replay({}, SOLVED_AT_2);
      expect(screen.getByTestId("real-speed")).toBeInTheDocument();
      fireEvent.pointerDown(speed("Yours"));
      fireEvent.change(speed("Yours"), { target: { value: "5" } });
      expect(speed("Yours")).toHaveValue("5");
      fireEvent.change(speed("Yours"), { target: { value: "2.2" } });
      expect(speed("Yours")).toHaveValue("2");
      fireEvent.pointerUp(speed("Yours"));
      fireEvent.change(speed("Yours"), { target: { value: "2.1" } });
      expect(speed("Yours")).toHaveValue("2.1");
    });

    it("keeps Better's own remembered speed", () => {
      const onTps = vi.fn<(tps: number) => void>();
      replay({ onTps, tps: 4, algorithms: new Map([["OLL 27", SUNE]]) });
      fireEvent.click(better());
      expect(speed("Better")).toHaveValue("4");
      expect(screen.getByText("4 TPS")).toBeVisible();
      expect(screen.queryByTestId("real-speed")).toBeNull();
      fireEvent.change(speed("Better"), { target: { value: "7" } });
      expect(onTps).toHaveBeenCalledWith(7);
    });
  });

  describe("moving through the solve", () => {
    const move = (at: number) => fireEvent.change(place(), { target: { value: String(at) } });

    it("moves the cube and the picked step at once, and stays there", () => {
      const { cube } = replay();
      fireEvent.click(box("Pair 1"));
      wait(BUFFER + 50);
      move(2750);
      expect(cube()).toBe(`${BEFORE_PAIR} R U'`);
      expect(heading()).toMatch(/^Pair 1/);
      expect(play()).toHaveAccessibleName("Play");
      move(5200);
      expect(cube()).toBe(`${BEFORE_OLL} R U R'`);
      expect(heading()).toMatch(/^OLL/);
      wait(3000);
      expect(cube()).toBe(`${BEFORE_OLL} R U R'`);
      fireEvent.click(play());
      wait(BUFFER + 130);
      expect(cube()).toBe(`${BEFORE_OLL} R U R' U`);
    });

    it("shows a turn part way when it is part way through it, forwards and backwards", () => {
      const { turn } = replay();
      const seen = [2100, 2200, 2300, 2400, 2500, 2550, 2600, 2300].map((at) => {
        move(at);
        return turn();
      });
      expect(seen).toEqual([1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 1.5].map((n) => expect.closeTo(n, 5)));
    });

    it("finishes the turn it was left in, at the same pace, when play is pressed", () => {
      const { turn } = replay();
      move(2300);
      fireEvent.click(play());
      wait(BUFFER);
      expect(turn()).toBeCloseTo(1.5, 1);
      wait(100);
      expect(turn()).toBeCloseTo(1.75, 1);
      wait(100);
      expect(turn()).toBeGreaterThanOrEqual(1.95);
    });

    it("ends with every turn made", () => {
      const { cube } = replay();
      move(5600);
      expect(cube()).toBe(`${BEFORE_OLL} ${SUNE_TURNS}`);
    });

    it("follows the solve as it plays, and moves half a second with the arrow keys", () => {
      replay();
      fireEvent.click(box("Pair 1"));
      wait(BUFFER + 200);
      expect(Number((place() as HTMLInputElement).value)).toBeGreaterThan(2500);
      fireEvent.change(place(), { target: { value: "1000" } });
      fireEvent.keyDown(place(), { key: "ArrowRight" });
      expect(place()).toHaveValue("1500");
      fireEvent.keyDown(place(), { key: "ArrowLeft" });
      fireEvent.keyDown(place(), { key: "ArrowLeft" });
      fireEvent.keyDown(place(), { key: "ArrowLeft" });
      fireEvent.keyDown(place(), { key: "ArrowLeft" });
      expect(place()).toHaveValue("0");
    });

    it("goes back to your own moves when Better was chosen", () => {
      const { cube } = replay({ algorithms: new Map([["OLL 27", SUNE]]) });
      fireEvent.click(better());
      move(450);
      expect(yours()).toHaveAttribute("aria-pressed", "true");
      expect(cube()).toBe(BEFORE_PAIR);
    });

    it("keeps the last known position through a stretch that was not seen", () => {
      const { turn } = replay({}, { ...REPLAYED, gaps: [{ from: 2600, to: 3500 }] });
      const seen = [2550, 3000, 3499, 3600].map((at) => {
        move(at);
        return turn();
      });
      expect(seen).toEqual([2, 2, 2, 4]);
    });
  });

  describe("with its video", () => {
    function withVideo(more: Partial<Parameters<typeof Analysis>[0]> = {}, current = REPLAYED) {
      const started = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
      const paused = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
      const played = replay({ video: "blob:solve-4", videoShown: true, ...more }, current);
      return { ...played, started, paused, video: played.container.querySelector("video")! };
    }

    it("keeps the video out of the way until it is asked for", () => {
      const onVideoShown = vi.fn<(shown: boolean) => void>();
      const { container } = replay({ video: "blob:solve-4", onVideoShown });
      expect(container.querySelector("video")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Show video" }));
      expect(onVideoShown).toHaveBeenCalledWith(true);
    });

    it("offers no video button for a solve without one", () => {
      replay();
      expect(screen.queryByRole("button", { name: /video/ })).toBeNull();
    });

    it("opens the video where the solve is", () => {
      const { video, started } = withVideo();
      expect(video.currentTime).toBeCloseTo(0.5 + 4.849, 3);
      expect(started).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Hide video" })).toBeInTheDocument();
    });

    it("moves the video to a clicked step at once and starts it 0.3 s later", () => {
      const { video, started } = withVideo();
      fireEvent.click(box("Pair 1"));
      expect(video.currentTime).toBeCloseTo(0.5 + 2.349, 3);
      wait(BUFFER - 20);
      expect(started).not.toHaveBeenCalled();
      wait(60);
      expect(started).toHaveBeenCalledOnce();
    });

    it("moves the video along with the slider, paused", () => {
      const { video, paused } = withVideo();
      paused.mockClear();
      fireEvent.change(place(), { target: { value: "2750" } });
      expect(video.currentTime).toBeCloseTo(0.5 + 2.75, 3);
      expect(paused).toHaveBeenCalled();
    });

    it("keeps the cube on the video's time", () => {
      const { video, cube } = withVideo();
      fireEvent.click(box("Pair 1"));
      wait(BUFFER + 100);
      expect(cube()).toBe(BEFORE_PAIR);
      video.currentTime = 0.5 + 2.7;
      wait(50);
      expect(cube()).toBe(`${BEFORE_PAIR} R U'`);
    });

    it("plays the video at the chosen speed, within what a browser can do", () => {
      const { video } = withVideo({}, { ...REPLAYED, ...slowed(REPLAYED, 0.5) });
      const speed = screen.getByRole("slider", { name: "Speed of Yours" });
      expect(video.playbackRate).toBe(1);
      fireEvent.change(speed, { target: { value: "2" } });
      expect(video.playbackRate).toBe(4);
      fireEvent.change(speed, { target: { value: "9" } });
      expect(video.playbackRate).toBe(16);
    });

    it("leaves the video still at the step while Better plays", () => {
      const { video, started, turn } = withVideo({ algorithms: new Map([["OLL 27", SUNE]]) });
      fireEvent.click(better());
      fireEvent(video, new Event("seeked"));
      wait(BUFFER + 300);
      expect(turn()).toBeGreaterThan(0);
      expect(started).not.toHaveBeenCalled();
      expect(better()).toHaveAttribute("aria-pressed", "true");
    });

    it("follows the video when it is moved, played or paused from its own controls", () => {
      const { video, cube } = withVideo();
      video.currentTime = 0.5 + 0.45;
      fireEvent(video, new Event("seeked"));
      expect(heading()).toMatch(/^Pair 1/);
      expect(cube()).toBe(BEFORE_PAIR);
      fireEvent.play(video);
      expect(play()).toHaveAccessibleName("Pause");
      fireEvent.pause(video);
      expect(play()).toHaveAccessibleName("Play");
    });

    it("treats a video with no known start as starting with the timer", () => {
      const { container } = show({ ...REPLAYED, videoStart: null }, [], { video: "blob:solve-4", videoShown: true });
      expect(container.querySelector("video")!.currentTime).toBeCloseTo(4.849, 3);
    });
  });
});

describe("a solve with the cube covered part of the way", () => {
  const COVERED = { ...REPLAYED, gaps: [{ from: 2400, to: 2800 }] };

  it("says when the cube was not seen, and what was seen of the step", () => {
    show(COVERED);
    expect(screen.getByRole("note")).toHaveTextContent("Not seen: 2.4 to 2.8 s");
    fireEvent.click(box("Pair 1"));
    expect(fact("Recognition")).toBe("not seen");
    expect(fact("Turning")).toBe("1 turn seen");
    expect(fact("Not seen")).toBe("2.4 to 2.8 s");
    expect(fact("Yours")).toBe("not seen R'");
    fireEvent.click(box("OLL"));
    expect(within(panel()).queryByText("Not seen")).toBeNull();
  });

  it("says nothing when the cube was seen all the way", () => {
    show(REPLAYED);
    expect(screen.queryByText(/Not seen/)).toBeNull();
  });
});

describe("a solve that was not finished", () => {
  const followed: AnalysisRecord = { ...REPLAYED, outcome: "full", penalty: "DNF" };
  const lost: AnalysisRecord = { ...REPLAYED, outcome: "partial" };

  it("says which steps were left when a DNF was followed to its end", () => {
    show(followed);
    expect(screen.getByRole("note")).toHaveTextContent("DNF: PLL not done");
  });

  it.each(["OK", "DNF"] as const)("says only that they were not worked out when the turns were lost: %s", (penalty) => {
    show({ ...lost, penalty }, [lost], { penalty });
    expect(screen.getByRole("note")).toHaveTextContent(/^PLL not worked out$/);
  });

  it("says nothing about steps when a followed solve counted", () => {
    show({ ...followed, penalty: "OK" }, [followed], { penalty: "OK" });
    expect(screen.queryByRole("note")).toBeNull();
  });
});

describe("a solve that did not start from its scramble", () => {
  const NOTE = "The cube did not match this scramble";
  it("says the start was not seen, not that the scramble was wrong, when the solve is picked up part way", () => {
    show({ ...record(4, [step("pair 2", 1000, 1400, 2000)]), start: "R U R'", gaps: [{ from: 0, to: 1000 }] });
    expect(screen.getByText(/The start of this solve was not seen/)).toBeTruthy();
    expect(screen.queryByText(new RegExp(NOTE))).toBeNull();
  });

  it("says so, and replays the cube from where it really started", () => {
    const { show: showReplay, cube } = fakeCube();
    const current = { ...record(4, [step("cross", 0, 400, 2000)]), start: "R U2" };
    show(current, [current], { showReplay });
    expect(screen.getByRole("note")).toHaveTextContent(NOTE);
    expect(cube()).toContain("R U2");
    expect(cube()).not.toContain("F2 D L'");
  });

  it("starts the cube from the scramble once that was edited, and drops the note", () => {
    const { show: showReplay, cube } = fakeCube();
    const current = { ...record(4, [step("cross", 0, 400, 2000)]), start: "R U2" };
    show(current, [current], { showReplay, scramble: "B2", edited: true });
    expect(screen.queryByText(new RegExp(NOTE))).toBeNull();
    expect(cube()).toContain("B2");
    expect(cube()).not.toContain("R U2");
  });

  it("keeps replaying from the first step seen when the scramble is edited but the start was not seen", () => {
    const { show: showReplay, cube } = fakeCube();
    const current = { ...record(4, [step("pair 2", 1000, 1400, 2000)]), start: "R U2", gaps: [{ from: 0, to: 1000 }] };
    show(current, [current], { showReplay, scramble: "B2", edited: true });
    expect(cube()).toContain("R U2");
    expect(cube()).not.toContain("B2");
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
    show(failed({ seconds: 10, frames: 300, read: 300, seen: 12, longestGapMs: 40 }), []);
    const note = screen.getByRole("status", { name: "Not analysed" });
    expect(note).toHaveTextContent("The cube was not seen during the solve.");
    expect(note).toHaveTextContent(
      "The camera gave 300 frames in 10.0 s (30 a second). The reader read 300 of them and saw the cube in 12.",
    );
    expect(note).toHaveTextContent("The cube was out of view or too small");
    expect(within(note).queryByRole("button", { name: "Download readings" })).toBeNull();
  });

  it("blames a slow camera when frames were few, and a stall when frames stopped", () => {
    show(failed({ seconds: 10, frames: 150, read: 150, seen: 150, longestGapMs: 1200 }), []);
    const note = screen.getByRole("status", { name: "Not analysed" });
    expect(note).toHaveTextContent("fewer than 25 frames a second");
    expect(note).toHaveTextContent("The camera stopped for 1.2 s");
    expect(note).not.toHaveTextContent("out of view");
  });

  it("says the reader skipped frames on a busy computer, not that the cube was out of view", () => {
    show(failed({ seconds: 10, frames: 600, read: 290, seen: 285, longestGapMs: 30 }), []);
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
    show(failed(null), []);
    expect(screen.getByRole("status", { name: "Not analysed" })).toHaveTextContent(
      "The cube was not seen during the solve.",
    );
  });
});
