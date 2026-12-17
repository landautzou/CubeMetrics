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
  /** Hold space for 0.6s from `start`, solve for `ms`, stop. */
  const solve = (start: number, ms: number) => {
    key("keyDown", start);
    key("keyUp", start + 600);
    key("keyDown", start + 600 + ms);
    key("keyUp", start + 700 + ms);
  };
  return { ...utils, deps, store, at, key, solve };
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

  it("lets you give a penalty or delete, for the last solve or any row in the list", async () => {
    const { solve } = setup();
    await screen.findByText("R U R' U'");
    solve(1_000, 12_000);
    solve(20_000, 10_000);
    const list = () => within(screen.getByTestId("solve-list"));

    fireEvent.click(within(screen.getByRole("group", { name: "Last solve" })).getByRole("button", { name: "+2" }));
    expect(screen.getByTestId("time")).toHaveTextContent("12.00+");
    expect(list().getByText("12.00+")).toBeInTheDocument();

    fireEvent.click(list().getByText("12.00"));
    fireEvent.click(within(screen.getByRole("group", { name: "Solve 1" })).getByRole("button", { name: "DNF" }));
    expect(list().getByText("DNF")).toBeInTheDocument();

    fireEvent.click(list().getByText("DNF"));
    fireEvent.click(within(screen.getByRole("group", { name: "Solve 1" })).getByRole("button", { name: "Delete" }));
    expect(list().queryByText("DNF")).not.toBeInTheDocument();
    expect(list().getAllByRole("row")).toHaveLength(1);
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
});
