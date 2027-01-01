import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AccountPlatform, Person } from "../platform/account";
import type { Platform } from "../platform/browser";
import { analysisFor } from "../storage/library";
import { memorySolveStore } from "../storage/memorySolveStore";
import type { SavedSolve } from "../storage/solveStore";
import { keyOf } from "../sync/content";
import type { Row, Upload } from "../sync/solves";
import { App } from "./App";

const ME: Person = { id: "me", email: "me@example.com" };

function fakeCloud() {
  const rows = new Map<string, Upload & { seq: number }>();
  const documents: { name: string; data: unknown }[] = [];
  let seq = 0;
  let down = false;
  const reach = () => {
    if (down) throw new Error("the server could not be reached.");
  };
  const copy = <T,>(value: T) => JSON.parse(JSON.stringify(value)) as T;
  const account = (device: string, signedIn: Person | null = ME): AccountPlatform => {
    let tell = (_person: Person | null) => {};
    let made = 0;
    return {
      problem: null,
      privacyPage: "/privacy.html",
      watch: (changed) => {
        tell = changed;
        changed(signedIn);
        return () => {};
      },
      signIn: vi.fn<AccountPlatform["signIn"]>(async () => tell(ME)),
      signOut: vi.fn<AccountPlatform["signOut"]>(async () => tell(null)),
      deleteEverything: vi.fn<AccountPlatform["deleteEverything"]>(async () => {
        rows.clear();
        tell(null);
      }),
      alone: (work) => work(),
      newDevice: () => `${device}${++made}`,
      server: {
        changes: async (after, notFrom) => {
          reach();
          return copy([...rows.values()].filter((r) => r.seq > after && r.device !== notFrom)) as Row[];
        },
        save: async (batch) => {
          reach();
          for (const row of batch) rows.set(row.key, { ...copy(row), seq: ++seq });
        },
        documents: async () => copy(documents),
        saveDocument: async (name, data) => {
          const at = documents.findIndex((one) => one.name === name);
          documents.splice(at === -1 ? documents.length : at, 1, { name, data: copy(data) });
        },
      },
    };
  };
  return { account, rows, documents, down: (now: boolean) => void (down = now) };
}

const solved = (id: number, ms: number): SavedSolve => ({
  id,
  ms,
  penalty: "OK",
  scramble: `R${id % 2 ? "" : "2"} U`,
  date: 1_797_000_000 + ms,
});

async function computer(account: AccountPlatform, solves: SavedSolve[] = [], saved: Record<string, string> = {}) {
  const storage = new Map(Object.entries(saved));
  const solveStore = memorySolveStore();
  await solveStore.addAll(solves.map((solve) => ({ solve, analysis: analysisFor(solve, solve.date * 1000, null) })));
  storage.set("cubemetrics.migrated", "1");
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
    openUrl: vi.fn<Platform["openUrl"]>(),
    confirm: vi.fn<Platform["confirm"]>(() => true),
    toggleFullscreen: () => {},
    openCamera: () => new Promise<MediaStream>(() => {}),
    openVideoFile: () => ({ url: "", release: () => {} }),
    showReplay: () => ({ load: () => {}, shade: () => {}, at: () => {}, turnBack: () => {}, stop: () => {} }),
    account,
  };
  const page = render(<App deps={deps} />);
  await within(page.container).findByTestId("app");
  const show = within(page.container);
  const button = (name: string | RegExp) => fireEvent.click(show.getByRole("button", { name }));
  const openAccount = () => {
    button("Menu");
    if (!show.queryByRole("button", { name: /^Account/ })) button("Your data");
    button(/^Account/);
    return show.getByRole("dialog", { name: "Account" });
  };
  const key = (type: "keyDown" | "keyUp", at: number) => {
    clock = at;
    act(() => void fireEvent[type](window, { code: "Space", key: " " }));
  };
  return { deps, storage, solveStore, show, button, openAccount, key, leave: page.unmount };
}

const times = async (store: Platform["solveStore"]) => (await store.load()).map(({ ms }) => ms).sort((a, b) => a - b);

describe("the account", () => {
  it("is not offered when this copy has no server", async () => {
    const { deps, leave } = await computer(fakeCloud().account("a", null));
    leave();
    const { account: _account, ...without } = deps;
    render(<App deps={without} />);
    fireEvent.click(await screen.findByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByRole("button", { name: "Your data" }));
    expect(screen.getByRole("button", { name: "Full backup" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Account/ })).not.toBeInTheDocument();
  });

  it("signs in from the menu, saves a backup first, and stores the solves of this computer", async () => {
    const { account, rows } = fakeCloud();
    const mine = account("a", null);
    const { deps, openAccount, show } = await computer(mine, [solved(1, 9000), solved(2, 8000)]);
    const dialog = openAccount();
    expect(rows.size).toBe(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => expect(rows.size).toBe(2));
    expect(deps.download).toHaveBeenCalledTimes(1);
    expect(within(dialog).getByText("me@example.com")).toBeInTheDocument();
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("Everything is synced"));
    expect(show.getByText(/A full backup of them is in your downloads/)).toBeInTheDocument();
  });

  it("does not sync when that backup fails", async () => {
    const { account, rows } = fakeCloud();
    const mine = account("a", null);
    const { deps, openAccount } = await computer(mine, [solved(1, 9000)]);
    vi.mocked(deps.download).mockImplementation(() => {
      throw new Error("blocked");
    });
    const dialog = openAccount();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("Not synced: the backup"));
    expect(rows.size).toBe(0);
  });

  it("shows another computer's solves, settings and marks here, and keeps this computer's own", async () => {
    const { account } = fakeCloud();
    const first = await computer(account("a"), [solved(1, 9000), solved(2, 8000)], {
      "cubemetrics.settings": JSON.stringify({ camera: false, useMilli: true }),
      "cubemetrics.training": JSON.stringify({ marks: { "PLL T": "known" } }),
    });
    await waitFor(() => expect(first.storage.get("cubemetrics.sync")).toContain("training"));
    first.leave();
    const second = await computer(account("b"), [solved(1, 7000)], {
      "cubemetrics.settings": JSON.stringify({ camera: false }),
    });
    expect(await second.show.findByText("solve: 3/3")).toBeInTheDocument();
    expect(await times(second.solveStore)).toEqual([7000, 8000, 9000]);
    await waitFor(() => expect(second.storage.get("cubemetrics.settings")).toContain('"useMilli":true'));
    await waitFor(() => expect(second.storage.get("cubemetrics.training")).toContain('"PLL T":"known"'));
  });

  it("sends a new solve and a deletion a few seconds later, but not while the timer runs", async () => {
    const { account, rows } = fakeCloud();
    const one = await computer(account("a"), [solved(1, 9000)]);
    await waitFor(() => expect(one.storage.get("cubemetrics.sync")).toContain("training"));
    vi.useFakeTimers();
    try {
      const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
      one.key("keyDown", 1000);
      one.key("keyUp", 2000);
      await pass(6 * 60_000);
      one.key("keyDown", 13_000);
      one.key("keyUp", 13_050);
      expect(rows.size).toBe(1);
      await pass(5000);
      expect([...rows.values()].map(({ solve }) => solve!.ms)).toEqual([9000, 11_000]);
      fireEvent.click(within(one.show.getByTestId("solve-list")).getAllByText("9.00")[0]!);
      await pass(0);
      fireEvent.click(one.show.getByRole("button", { name: "Delete" }));
      await pass(5000);
      expect(rows.get(keyOf(solved(1, 9000)))!.deleted).toBe(true);
      expect(await times(one.solveStore)).toEqual([11_000]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("says when the server can't be reached, keeps timing, and catches up on Sync now", async () => {
    const { account, rows, down } = fakeCloud();
    down(true);
    const { openAccount } = await computer(account("a"), [solved(1, 9000)]);
    const dialog = openAccount();
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("could not be reached"));
    down(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Sync now" }));
    await waitFor(() => expect(rows.size).toBe(1));
  });

  it("shows a pulled solve once when the browser could not store it the first time", async () => {
    const { account } = fakeCloud();
    const first = await computer(account("a"), [solved(1, 1000), solved(2, 2000)]);
    await waitFor(() => expect(first.storage.get("cubemetrics.sync")).toContain("training"));
    first.leave();
    const mine = account("b", null);
    const second = await computer(mine, [solved(1, 9000)]);
    second.solveStore.failAfterAdds(0);
    const dialog = second.openAccount();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => expect(within(dialog).getByRole("status")).toHaveTextContent("write failed"));
    expect(second.show.getByText("solve: 1/1")).toBeInTheDocument();
    second.solveStore.failAfterAdds(null);
    fireEvent.click(within(dialog).getByRole("button", { name: "Sync now" }));
    expect(await second.show.findByText("solve: 3/3")).toBeInTheDocument();
  });

  it("asks before it puts solves synced with one account into another, and signs out on no", async () => {
    const { account, rows } = fakeCloud();
    const other = { user: "someone", device: "x", cursor: 0, known: {}, documents: {} };
    const mine = account("a", null);
    const { deps, openAccount } = await computer(mine, [solved(1, 9000)], {
      "cubemetrics.sync": JSON.stringify(other),
    });
    vi.mocked(deps.confirm).mockReturnValue(false);
    const dialog = openAccount();
    fireEvent.click(within(dialog).getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => expect(mine.signOut).toHaveBeenCalled());
    expect(vi.mocked(deps.confirm).mock.calls[0]![0]).toContain("synced with another account");
    expect(rows.size).toBe(0);
  });

  it("deletes the account after asking, and leaves the solves on this computer", async () => {
    const { account, rows } = fakeCloud();
    const { deps, openAccount, solveStore, storage, show } = await computer(account("a"), [solved(1, 9000)]);
    await waitFor(() => expect(rows.size).toBe(1));
    const dialog = openAccount();
    vi.mocked(deps.confirm).mockReturnValueOnce(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete account" }));
    expect(deps.account!.deleteEverything).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Delete account" }));
    expect(await show.findByText(/everything in it are deleted/)).toBeInTheDocument();
    expect(rows.size).toBe(0);
    expect(storage.has("cubemetrics.sync")).toBe(false);
    expect(await times(solveStore)).toEqual([9000]);
  });

  it("keeps the open solve open when a sync puts older solves before it", async () => {
    const { account } = fakeCloud();
    const first = await computer(account("a"), [solved(1, 1000), solved(2, 2000)]);
    await waitFor(() => expect(first.storage.get("cubemetrics.sync")).toContain("training"));
    first.leave();
    const mine = account("b", null);
    const second = await computer(mine, [solved(1, 9000)]);
    fireEvent.click(within(second.show.getByTestId("solve-list")).getAllByText("9.00")[0]!);
    await second.show.findByRole("dialog", { name: "Solve No. 1" });
    await act(() => mine.signIn());
    expect(await second.show.findByRole("dialog", { name: "Solve No. 3" })).toBeInTheDocument();
  });
});
