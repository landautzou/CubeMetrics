import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { Platform } from "../platform/browser";
import { analysisFor } from "../storage/library";
import { memorySolveStore } from "../storage/memorySolveStore";
import type { SavedSolve } from "../storage/solveStore";
import { App } from "./App";

const solved = (id: number, ms: number, session?: string): SavedSolve => ({
  id,
  ms,
  penalty: "OK",
  scramble: "R U",
  date: 1_797_000_000 + id,
  ...(session ? { session } : {}),
});

async function setup(solves: SavedSolve[], saved: Record<string, string> = {}) {
  const storage = new Map(Object.entries({ "cubemetrics.migrated": "1", ...saved }));
  const solveStore = memorySolveStore();
  await solveStore.addAll(solves.map((solve) => ({ solve, analysis: analysisFor(solve, solve.date * 1000, null) })));
  let clock = 0;
  const deps: Platform = {
    now: () => clock,
    today: () => new Date(2026, 11, 31, 15, 0),
    nextScramble: async () => "R U",
    scrambleTo: async () => "R U",
    storage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => void storage.set(k, v),
      removeItem: (k) => void storage.delete(k),
    },
    solveStore,
    record: () => ({ stop: async () => new Blob([]), cancel: () => {} }),
    speak: () => {},
    download: vi.fn<Platform["download"]>(),
    clipboard: async () => {},
    openUrl: () => {},
    confirm: vi.fn<Platform["confirm"]>(() => true),
    toggleFullscreen: () => {},
    openCamera: () => new Promise<MediaStream>(() => {}),
    openVideoFile: () => ({ url: "", release: () => {} }),
    showReplay: () => ({ load: () => {}, shade: () => {}, at: () => {}, turnBack: () => {}, stop: () => {} }),
  };
  const page = render(<App deps={deps} />);
  await screen.findByTestId("app");
  await act(async () => {});
  const key = (type: "keyDown" | "keyUp", at: number) => {
    clock = at;
    act(() => void fireEvent[type](window, { code: "Space", key: " " }));
  };
  const solve = (start: number, ms: number) => {
    key("keyDown", start);
    key("keyUp", start + 1000);
    key("keyDown", start + 1000 + ms);
    key("keyUp", start + 1050 + ms);
  };
  return { deps, solveStore, storage, solve, leave: page.unmount };
}

const picker = () => screen.getByRole<HTMLSelectElement>("combobox", { name: "Session" });
const open = () => picker().selectedOptions[0]!.textContent;
const pick = (name: string) => fireEvent.change(picker(), { target: { value: `session:${name}` } });
const edit = () => {
  fireEvent.change(picker(), { target: { value: "new" } });
  return screen.getByRole("dialog", { name: "Sessions" });
};
const times = () => within(screen.getByTestId("solve-list")).queryAllByRole("row").length;
const kept = async (store: Platform["solveStore"]) => (await store.load()).map(({ ms, session }) => [ms, session]);

describe("sessions", () => {
  it("starts a new one with its own list and averages, and keeps new solves in it after a reload", async () => {
    const first = await setup([1, 2, 3, 4, 5].map((id) => solved(id, 9000)));
    expect(open()).toBe("Main (5)");
    const dialog = edit();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "New session" }), {
      target: { value: " One-handed " },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Start" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(open()).toBe("One-handed (0)");
    expect(times()).toBe(0);
    first.solve(1000, 20_000);
    expect(open()).toBe("One-handed (1)");
    expect(screen.getByTestId("best-single")).toHaveTextContent("20.00");
    expect(screen.getByTestId("current-ao5")).toHaveTextContent("–");
    const saved = Object.fromEntries(first.storage);
    const solves = await first.solveStore.load();
    first.leave();
    await setup(solves, saved);
    expect(open()).toBe("One-handed (1)");
    pick("Main");
    expect(times()).toBe(5);
    expect(screen.getByTestId("current-ao5")).toHaveTextContent("9.00");
  });

  it("opens the newest solve's session on a computer where none was picked yet", async () => {
    await setup([solved(1, 9000), solved(2, 8000, "Slow")]);
    expect(open()).toBe("Slow (1)");
  });

  it("numbers and opens the right solve, and moves it to another session", async () => {
    const { solveStore } = await setup([solved(1, 9000), solved(2, 8000, "Slow"), solved(3, 7000)], {
      "cubemetrics.session": '"Main"',
    });
    fireEvent.click(within(screen.getByTestId("solve-list")).getAllByText("7.00")[0]!);
    const popup = await screen.findByRole("dialog", { name: "Solve No. 2" });
    fireEvent.change(within(popup).getByRole("combobox", { name: "Session" }), { target: { value: "Slow" } });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(open()).toBe("Main (1)");
    await waitFor(async () =>
      expect(await kept(solveStore)).toEqual([
        [9000, undefined],
        [8000, "Slow"],
        [7000, "Slow"],
      ]),
    );
  });

  it("renames a session, and joins two after asking", async () => {
    const { deps, solveStore } = await setup([solved(1, 9000), solved(2, 8000, "Slow")], {
      "cubemetrics.session": '"Slow"',
    });
    const rename = (from: string, to: string) => {
      const row = within(edit()).getByRole("textbox", { name: `Name of ${from}` });
      fireEvent.change(row, { target: { value: to } });
      fireEvent.click(screen.getByRole("button", { name: "Rename" }));
      fireEvent.click(screen.getByRole("button", { name: "OK" }));
    };
    rename("Slow", "Careful");
    expect(open()).toBe("Careful (1)");
    expect(deps.confirm).not.toHaveBeenCalled();
    vi.mocked(deps.confirm).mockReturnValueOnce(false);
    rename("Careful", "Main");
    expect(open()).toBe("Careful (1)");
    rename("Careful", "Main");
    expect(open()).toBe("Main (2)");
    await waitFor(async () =>
      expect((await kept(solveStore)).map(([, session]) => session)).toEqual([undefined, undefined]),
    );
  });

  it("deletes a session with its solves after asking, and opens another", async () => {
    const { deps, solveStore } = await setup([solved(1, 9000), solved(2, 8000, "Slow"), solved(3, 7000, "Slow")], {
      "cubemetrics.session": '"Slow"',
    });
    vi.mocked(deps.confirm).mockReturnValueOnce(false);
    const dialog = edit();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Slow" }));
    expect(open()).toBe("Slow (2)");
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete Slow" }));
    expect(vi.mocked(deps.confirm).mock.lastCall![0]).toContain('Delete "Slow" with its 2 solves?');
    expect(open()).toBe("Main (1)");
    await waitFor(async () => expect(await kept(solveStore)).toEqual([[9000, undefined]]));
  });

  it("imports a csTimer file with one session into the open one, and several under their own names", async () => {
    const { deps, solveStore } = await setup([solved(1, 9000)]);
    const importing = async (sessions: Record<string, unknown>, names: Record<string, unknown>) => {
      const text = JSON.stringify({ ...sessions, properties: { sessionData: JSON.stringify(names) } });
      const file = new File([text], "a.txt");
      const before = vi.mocked(deps.confirm).mock.calls.length;
      fireEvent.change(screen.getByLabelText("File to import"), { target: { files: [file] } });
      await waitFor(() => expect(vi.mocked(deps.confirm).mock.calls.length).toBeGreaterThan(before));
      await act(async () => {});
    };
    const dialog = edit();
    fireEvent.change(within(dialog).getByRole("textbox", { name: "New session" }), { target: { value: "Old" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Start" }));
    await importing({ session1: [[[0, 5000], "R", "", 10]] }, { 1: { name: 1, opt: {} } });
    await importing(
      { session1: [[[0, 6000], "R", "", 20]], session2: [[[0, 7000], "R", "", 30]] },
      { 1: { name: 1, opt: {} }, 2: { name: "Feet", opt: {} } },
    );
    expect(vi.mocked(deps.confirm).mock.lastCall![0]).toContain("They go into 2 sessions: Session 1 and Feet.");
    expect((await kept(solveStore)).slice(1)).toEqual([
      [5000, "Old"],
      [6000, "Session 1"],
      [7000, "Feet"],
    ]);
  });
});

describe("the progress page", () => {
  const on = (date: number, ms: number, from: number, session?: string) =>
    Array.from({ length: 12 }, (_, i) => ({
      ...solved(from + i, ms, session),
      date: new Date(2026, 11, date, 12, i).getTime() / 1000,
    }));

  it("says how much faster the open session got, shows each day, and closes with Escape", async () => {
    await setup([...on(1, 15_000, 1), ...on(20, 12_000, 20), ...on(21, 30_000, 40, "Slow")], {
      "cubemetrics.session": '"Main"',
    });
    fireEvent.click(screen.getByRole("button", { name: "Progress" }));
    const page = await screen.findByRole("region", { name: "Progress" });
    await waitFor(() => expect(page).toHaveTextContent("Your last 12 solves average 12.00."));
    expect(page).toHaveTextContent("averaged 15.00: 3.00 s faster.");
    expect(within(page).getByRole("heading", { name: "Progress: Main" })).toBeInTheDocument();
    const graph = within(page).getByRole("slider", { name: "Average over time" });
    expect(graph).toHaveAttribute("aria-valuetext", "Dec 20: 12.00, 12 solves");
    fireEvent.keyDown(graph, { key: "ArrowLeft" });
    expect(within(page).getByRole("status")).toHaveTextContent("15.00Dec 112 solves");
    fireEvent.click(within(page).getByRole("button", { name: "Last year" }));
    expect(within(page).getAllByRole("row")).toHaveLength(3);
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(screen.queryByRole("region", { name: "Progress" })).not.toBeInTheDocument();
  });

  it("says what is missing when there are too few solves", async () => {
    await setup(on(1, 15_000, 1).slice(0, 3));
    fireEvent.click(screen.getByRole("button", { name: "Progress" }));
    const page = await screen.findByRole("region", { name: "Progress" });
    await waitFor(() => expect(page).toHaveTextContent("Only 3 solves in this time."));
    expect(page).toHaveTextContent("The graph starts when two different days have 5 solves or more.");
    expect(within(page).queryByRole("slider")).not.toBeInTheDocument();
  });
});
