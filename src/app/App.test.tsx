import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App, type AppDeps } from "./App";

/** A fake world: a clock we set by hand, scrambles from a list, in-memory storage. */
function setup(overrides: Partial<AppDeps> = {}, saved: Record<string, string> = {}) {
  let clock = 0;
  const scrambles = ["R U R' U'", "F2 D L'", "B R2 U", "L D2 F'"];
  const store = new Map(Object.entries(saved));
  const deps: AppDeps = {
    now: () => clock,
    nextScramble: async () => scrambles.shift() ?? "U",
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
    ding: vi.fn(),
    download: vi.fn(),
    ...overrides,
  };
  const utils = render(<App deps={deps} />);
  const at = (ms: number) => (clock = ms);
  const key = (type: "keyDown" | "keyUp", ms: number) => {
    at(ms);
    act(() => void fireEvent[type](window, { code: "Space", key: " " }));
  };
  /** Press and release any key by its KeyboardEvent code, e.g. "KeyA", "Escape". */
  const press = (code: string, ms: number) => {
    at(ms);
    act(() => void fireEvent.keyDown(window, { code, key: code }));
    act(() => void fireEvent.keyUp(window, { code, key: code }));
  };
  /** Hold space for 0.6s from `start`, solve for `ms`, stop. */
  const solve = (start: number, ms: number) => {
    key("keyDown", start);
    key("keyUp", start + 600);
    key("keyDown", start + 600 + ms);
    key("keyUp", start + 700 + ms);
  };
  return { ...utils, deps, store, at, key, press, solve };
}

describe("App", () => {
  it("records a solve: big time, a row in the list, and a fresh scramble", async () => {
    const { solve } = setup();
    expect(await screen.findByText("R U R' U'")).toBeInTheDocument();
    solve(1_000, 12_345);
    expect(screen.getByTestId("time")).toHaveTextContent("12.34");
    expect(within(screen.getByTestId("solve-list")).getByText("12.34")).toBeInTheDocument();
    expect(await screen.findByText("F2 D L'")).toBeInTheDocument();
  });

  it("says 'solve' instead of showing the running clock", async () => {
    const { key } = setup();
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    expect(screen.getByTestId("time")).toHaveTextContent(/^solve$/);
  });

  it("compares each solve with the one before: green when faster, red when slower", async () => {
    const { solve } = setup();
    await screen.findByText("R U R' U'");
    solve(1_000, 12_000);
    expect(screen.queryByTestId("diff")).not.toBeInTheDocument();
    solve(20_000, 11_440);
    expect(screen.getByTestId("diff")).toHaveTextContent("-0.56");
    expect(screen.getByTestId("diff")).toHaveClass("faster");
    solve(40_000, 13_000);
    expect(screen.getByTestId("diff")).toHaveTextContent("+1.56");
    expect(screen.getByTestId("diff")).toHaveClass("slower");
  });

  it("runs inspection when switched on, and dings at 5 seconds left", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { key, at, deps } = setup();
      await screen.findByText("R U R' U'");
      fireEvent.click(screen.getByLabelText("Inspection"));
      key("keyDown", 1_000);
      key("keyUp", 1_100);
      expect(screen.getByTestId("time")).toHaveTextContent(/^15$/);
      at(11_100);
      act(() => void vi.advanceTimersByTime(100));
      expect(deps.ding).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("time")).toHaveTextContent(/^5$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows current vs best, the count and mean, and ao5/ao12 beside every solve", async () => {
    const { solve } = setup();
    await screen.findByText("R U R' U'");
    [12_000, 10_000, 11_000, 15_000, 9_000].forEach((ms, i) => solve(i * 30_000 + 1_000, ms));

    const best = within(screen.getByTestId("vs-best"));
    const cells = (name: string) =>
      within(best.getByRole("row", { name: new RegExp(`^${name}\\b`) }))
        .getAllByRole("cell")
        .map((c) => c.textContent);
    expect(cells("time")).toEqual(["9.00", "9.00"]);
    expect(cells("mo3")).toEqual(["11.67", "11.00"]); // (11 + 15 + 9) / 3 rounds to 11.67; best 12, 10, 11
    expect(cells("ao5")).toEqual(["11.00", "11.00"]); // drop 9 and 15
    expect(cells("ao12")).toEqual(["–", "–"]);
    expect(cells("ao100")).toEqual(["–", "–"]);

    expect(screen.getByTestId("count")).toHaveTextContent("5");
    expect(screen.getByTestId("mean")).toHaveTextContent("11.40");

    const rows = within(screen.getByTestId("solve-list")).getAllByRole("row");
    expect(within(rows[0]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["5", "9.00", "11.00", "–"]);
    expect(within(rows[4]!).getAllByRole("cell").map((c) => c.textContent)).toEqual(["1", "12.00", "–", "–"]);
  });

  it("keeps solves and the inspection setting across a reload", async () => {
    const first = setup();
    await screen.findByText("R U R' U'");
    fireEvent.click(screen.getByLabelText("Inspection"));
    first.key("keyDown", 1_000);
    first.key("keyUp", 1_100); // inspection starts
    first.key("keyDown", 2_000);
    first.key("keyUp", 2_600); // solve starts
    first.key("keyDown", 12_600);
    first.unmount();

    setup({}, Object.fromEntries(first.store));
    expect(within(screen.getByTestId("solve-list")).getByText("10.00")).toBeInTheDocument();
    expect(screen.getByLabelText("Inspection")).toBeChecked();
  });

  it("draws the scrambled cube as a net", async () => {
    setup({ nextScramble: async () => "R" });
    await screen.findByText("R");
    const net = screen.getByTestId("cube-net");
    const stickers = "URFDLB"
      .split("")
      .map((face) =>
        Array.from(net.querySelectorAll(`[data-face="${face}"] [data-color]`), (el) => el.getAttribute("data-color")).join(""),
      )
      .join("");
    expect(stickers).toBe("UUFUUFUUF" + "RRRRRRRRR" + "FFDFFDFFD" + "DDBDDBDDB" + "LLLLLLLLL" + "UBBUBBUBB");
  });

  it("exports every solve as a cstimer file", async () => {
    const { solve, deps } = setup();
    await screen.findByText("R U R' U'");
    solve(1_000, 12_345);
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    const [filename, text] = (deps.download as ReturnType<typeof vi.fn>).mock.calls[0]!;
    expect(filename).toMatch(/^cstimer_\d{8}_\d{6}\.txt$/);
    const parsed = JSON.parse(text);
    expect(parsed.session1).toEqual([[[0, 12_345], "R U R' U'", "", expect.any(Number)]]);
  });

  it("stops a running solve with any key, and records it", async () => {
    const { key, press } = setup();
    await screen.findByText("R U R' U'");
    ["KeyA", "Enter", "ShiftLeft", "Digit7"].forEach((code, i) => {
      const start = i * 20_000 + 1_000;
      key("keyDown", start);
      key("keyUp", start + 400);
      press(code, start + 400 + 5_000 + i * 10);
    });
    const times = within(screen.getByTestId("solve-list"))
      .getAllByRole("row")
      .map((r) => within(r).getAllByRole("cell")[1]!.textContent);
    expect(times).toEqual(["5.03", "5.02", "5.01", "5.00"]);
  });

  it("cancels a held start with escape, but escape while running records the time", async () => {
    const { key, press } = setup();
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    press("Escape", 1_400);
    key("keyUp", 1_500);
    expect(screen.getByTestId("time")).toHaveTextContent("0.00");
    expect(screen.getByTestId("count")).toHaveTextContent("0");

    key("keyDown", 5_000);
    key("keyUp", 5_400);
    press("Escape", 12_400);
    expect(screen.getByTestId("time")).toHaveTextContent("7.00");
    expect(screen.getByTestId("count")).toHaveTextContent("1");
  });

  it("puts Export and Inspection in the scramble bar, and stats, count and solves in one column", async () => {
    setup();
    const bar = screen.getByRole("banner");
    expect(await within(bar).findByText("R U R' U'")).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: "Export" })).toBeInTheDocument();
    expect(within(bar).getByLabelText("Inspection")).toBeInTheDocument();

    const column = screen.getByRole("complementary", { name: "Statistics" });
    const order = ["vs-best", "count", "mean", "solve-list"].map((id) => within(column).getByTestId(id));
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it("keeps the timer area free of solve controls", async () => {
    const { solve } = setup();
    await screen.findByText("R U R' U'");
    solve(1_000, 10_000);
    expect(within(screen.getByRole("main")).queryAllByRole("button")).toEqual([]);
  });

  it("opens a popup for a clicked time to change its penalty, delete it, or retry its scramble", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 16, 21, 5, 9));
    try {
      const { solve, key } = setup();
      await screen.findByText("R U R' U'");
      solve(1_000, 12_000);
      await screen.findByText("F2 D L'");
      solve(20_000, 10_000);
      const list = () => within(screen.getByTestId("solve-list"));

      fireEvent.click(list().getByText("12.00"));
      const popup = within(screen.getByRole("dialog", { name: "Solve 1" }));
      expect(popup.getByText("#1").tagName).toBe("STRONG");
      expect(popup.getByTestId("popup-time")).toHaveTextContent("12.00");
      expect(popup.getByText("R U R' U'")).toBeInTheDocument();
      expect(popup.getByText("2026-12-16 21:05:09")).toBeInTheDocument();

      const penalty = within(popup.getByRole("group", { name: "Penalty" }));
      expect(penalty.getByRole("button", { name: "OK" })).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(penalty.getByRole("button", { name: "+2" }));
      expect(popup.getByTestId("popup-time")).toHaveTextContent("14.00+");
      expect(list().getByText("14.00+")).toBeInTheDocument();
      fireEvent.click(penalty.getByRole("button", { name: "DNF" }));
      expect(list().getByText("DNF")).toBeInTheDocument();
      fireEvent.click(penalty.getByRole("button", { name: "OK" }));
      expect(list().getByText("12.00")).toBeInTheDocument();

      // space does nothing while the popup is open; the OK at the bottom closes it
      key("keyDown", 40_000);
      key("keyUp", 40_500);
      expect(screen.getByTestId("time")).toHaveTextContent(/^10\.00$/);
      fireEvent.click(popup.getByTestId("popup-ok"));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      // Escape closes it too
      fireEvent.click(list().getByText("12.00"));
      act(() => void fireEvent.keyDown(window, { code: "Escape", key: "Escape" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

      // Retry puts that solve's scramble back up
      fireEvent.click(list().getByText("12.00"));
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(within(screen.getByRole("banner")).getByText("R U R' U'")).toBeInTheDocument();

      // the X deletes the solve
      fireEvent.click(list().getByText("10.00"));
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(list().getAllByRole("row")).toHaveLength(1);
      expect(list().getByText("12.00")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops a held start when the window loses focus", async () => {
    const { key, at } = setup();
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    at(1_500);
    act(() => void fireEvent.blur(window));
    expect(screen.getByTestId("time")).toHaveClass("cue-none");
  });

  it("gets a fresh scramble when retrying a solve that never had one", async () => {
    let resolveFirst: (s: string) => void = () => {};
    const next = vi
      .fn<() => Promise<string>>()
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockResolvedValue("D2 B");
    const { solve } = setup({ nextScramble: next });
    solve(1_000, 9_000); // before any scramble arrived
    await act(async () => resolveFirst("late"));
    fireEvent.click(within(screen.getByTestId("solve-list")).getByText("9.00"));
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await within(screen.getByRole("banner")).findByText("D2 B")).toBeInTheDocument();
  });

  it("skips malformed saved solves instead of failing to load", () => {
    const good = { ms: 9_000, penalty: "OK", scramble: "R", date: 1_800_000_000 };
    setup({}, { "cubemetrics.solves": JSON.stringify([null, { ms: 1 }, good, { ...good, penalty: "+3" }]) });
    expect(screen.getByTestId("count")).toHaveTextContent("1");
    expect(within(screen.getByTestId("solve-list")).getByText("9.00")).toBeInTheDocument();
  });
});
