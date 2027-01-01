import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";
import type { AnalysisPlatform, LookPlatform, Platform, Recording } from "../platform/browser";
import type { FromSearch, ToSearch } from "../analysis/protocol";
import type { FromFollow, ToFollow } from "../analysis/followProtocol";
import type { FromReader, ToReader } from "../reading/protocol";
import type { ScrambleState } from "../tracking/follow";
import { CAMERA } from "../tracking/naming";
import { unpackClip } from "../tracking/readings";
import solve2at60 from "../fixtures/readings/solve-2-60.json";
import { formatDate } from "../stats/format";
import { cut, FIRST_ZONES, packPlaces, SMALL_HEIGHT, SMALL_WIDTH, type Zone } from "../hands/places";
import type { Patch } from "../hands/wrists";
import { analysisFor } from "../storage/library";
import { memorySolveStore } from "../storage/memorySolveStore";
import type { AnalysisRecord } from "../storage/solveStore";

const SETTINGS_KEY = "cubemetrics.settings";
const SOLVES_KEY = "cubemetrics.solves";

async function setup(overrides: Partial<Platform> = {}, saved: Record<string, string> = {}) {
  let clock = 0;
  const scrambles = ["R U R' U'", "F2 D L'", "B R2 U", "L D2 F'", "D2 B", "U2 F'"];
  const store = new Map(Object.entries(saved));
  const deps: Platform = {
    now: () => clock,
    nextScramble: async () => scrambles.shift() ?? "U",
    scrambleTo: async () => "R U F'",
    storage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => void store.set(k, v),
      removeItem: (k) => void store.delete(k),
    },
    speak: vi.fn<Platform["speak"]>(),
    download: vi.fn<Platform["download"]>(),
    clipboard: vi.fn<Platform["clipboard"]>(async () => {}),
    openUrl: vi.fn<Platform["openUrl"]>(),
    confirm: vi.fn<Platform["confirm"]>(() => true),
    toggleFullscreen: vi.fn<Platform["toggleFullscreen"]>(),
    openCamera: vi.fn<Platform["openCamera"]>(() => new Promise<MediaStream>(() => {})),
    openVideoFile: vi.fn<Platform["openVideoFile"]>((file) => ({ url: `blob:${file.name}`, release: () => {} })),
    showReplay: vi.fn<Platform["showReplay"]>(() => ({
      load: () => {},
      shade: () => {},
      at: () => {},
      turnBack: () => {},
      stop: () => {},
    })),
    solveStore: memorySolveStore(),
    record: vi.fn<Platform["record"]>(() => ({
      stop: async () => new Blob([new Uint8Array(2_400_000)], { type: "video/webm" }),
      cancel: () => {},
    })),
    today: () => new Date(2026, 11, 17),
    ...overrides,
  };
  const utils = render(<App deps={deps} />);
  await screen.findByTestId("app");
  await act(async () => {});
  const at = (ms: number) => (clock = ms);
  const key = (type: "keyDown" | "keyUp", ms: number) => {
    at(ms);
    act(() => void fireEvent[type](window, { code: "Space", key: " " }));
  };
  const press = (code: string, ms: number, keyName = code) => {
    at(ms);
    act(() => void fireEvent.keyDown(window, { code, key: keyName }));
    act(() => void fireEvent.keyUp(window, { code, key: keyName }));
  };
  const solve = (start: number, ms: number) => {
    key("keyDown", start);
    key("keyUp", start + 600);
    key("keyDown", start + 600 + ms);
    key("keyUp", start + 700 + ms);
  };
  return { ...utils, deps, store, at, key, press, solve };
}

const savedSolves = (...ms: number[]) =>
  JSON.stringify(ms.map((m, i) => ({ ms: m, penalty: "OK", scramble: `S${i + 1}`, date: 1_797_484_800 + i * 60 })));

const cssVar = (name: string) => screen.getByTestId("app").style.getPropertyValue(name);
const listRows = () => within(screen.getByTestId("solve-list")).queryAllByRole("row");
const listedNumbers = () => listRows().map((r) => within(r).getAllByRole("cell")[0]!.textContent);

async function openAnalysis(popup: HTMLElement) {
  await waitFor(() => expect(within(popup).getByRole("tab", { name: "Analysis" })).toBeEnabled());
  fireEvent.click(within(popup).getByRole("tab", { name: "Analysis" }));
}

function showFields(popup: HTMLElement) {
  fireEvent.click(within(popup).getByRole("tab", { name: "Solve" }));
  return popup;
}

const MENU_GROUPS: Record<string, string[]> = {
  Camera: ["Camera is on Turn off", "Camera is off Turn on", "Set up camera", "Solve analysis", "Upload video"],
  "Your data": ["Import", "Export", "Full backup"],
  Help: ["Install app", "Credits"],
};
function fromMenu(item: string) {
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  const group = Object.keys(MENU_GROUPS).find((name) => MENU_GROUPS[name]!.includes(item));
  const button = group && screen.getByRole("button", { name: group });
  if (button && button.getAttribute("aria-expanded") === "false") fireEvent.click(button);
  fireEvent.click(screen.getByRole("button", { name: item }));
}
function openHandsSetup() {
  fromMenu("Set up camera");
  fireEvent.click(screen.getByRole("tab", { name: "Hands-free" }));
}
function openSettings() {
  fromMenu("Settings");
  return screen.getByRole("dialog", { name: "OPTION" });
}
function setOption(label: string | RegExp, value: string | boolean) {
  const dialog = openSettings();
  const control = within(dialog).getByLabelText(label);
  if (typeof value === "boolean") {
    if ((control as HTMLInputElement).checked !== value) fireEvent.click(control);
  } else fireEvent.change(control, { target: { value } });
  fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
}

const average = (text: string) => screen.getByText((_, el) => el!.matches(".cm-avg > *") && el!.textContent === text);

describe("timing", () => {
  it("records a solve: big time, a row in the list, and a fresh scramble", async () => {
    const { solve } = await setup();
    expect(await screen.findByText("R U R' U'")).toBeInTheDocument();
    solve(1_000, 12_345);
    expect(screen.getByTestId("time")).toHaveTextContent("12.34");
    expect(within(screen.getByTestId("solve-list")).getByText("12.34")).toBeInTheDocument();
    expect(await screen.findByText("F2 D L'")).toBeInTheDocument();
  });

  it("runs the clock in tenths while solving, or says 'solve' with timer update None", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { key, at } = await setup();
      await screen.findByText("R U R' U'");
      key("keyDown", 1_000);
      key("keyUp", 1_600);
      at(13_950);
      act(() => void vi.advanceTimersByTime(100));
      expect(screen.getByTestId("time")).toHaveTextContent(/^12\.3$/);
      key("keyDown", 14_000);
      setOption("Timer update is:", "n");
      key("keyDown", 20_000);
      key("keyUp", 20_600);
      expect(screen.getByTestId("time")).toHaveTextContent(/^solve$/);
    } finally {
      vi.useRealTimers();
    }
  });

  it("compares each solve with the one before: green when faster, red when slower", async () => {
    const { solve } = await setup();
    await screen.findByText("R U R' U'");
    solve(1_000, 12_000);
    expect(screen.queryByTestId("diff")).not.toBeInTheDocument();
    solve(20_000, 11_440);
    expect(screen.getByTestId("diff")).toHaveTextContent("(-0.56)");
    expect(screen.getByTestId("diff")).toHaveClass("faster");
    solve(40_000, 13_000);
    expect(screen.getByTestId("diff")).toHaveTextContent("(+1.56)");
    expect(screen.getByTestId("diff")).toHaveClass("slower");
    setOption("show difference label:", "n");
    expect(screen.queryByTestId("diff")).not.toBeInTheDocument();
  });

  it("shows ao5 and ao12 under the time once there are enough solves", async () => {
    const { solve } = await setup({}, { [SOLVES_KEY]: savedSolves(10_000, 11_000, 12_000, 13_000) });
    await screen.findByText("R U R' U'");
    expect(screen.queryByText(/^ao5:/)).not.toBeInTheDocument();
    solve(1_000, 14_000);
    expect(average("ao5: 12.00")).toBeInTheDocument();
    expect(screen.queryByText(/^ao12:/)).not.toBeInTheDocument();
    setOption("show average label", false);
    expect(screen.queryByText(/^ao5:/)).not.toBeInTheDocument();
  });

  it("stops a running solve with any key by default, and only with space when set to Spacebar", async () => {
    const { key, press } = await setup();
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    press("KeyA", 11_600, "a");
    expect(screen.getByTestId("time")).toHaveTextContent("10.00");
    setOption("Stop/step timer by:", "space");
    key("keyDown", 20_000);
    key("keyUp", 20_600);
    press("KeyA", 25_000, "a");
    press("Enter", 25_500, "Enter");
    key("keyDown", 30_600);
    key("keyUp", 30_700);
    expect(screen.getByTestId("time")).toHaveTextContent("10.00");
    expect(listRows()).toHaveLength(2);
  });

  it("cancels a held start with escape, but escape while running records the time", async () => {
    const { key, press } = await setup();
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    press("Escape", 1_400);
    key("keyUp", 1_600);
    expect(within(screen.getByTestId("solve-list")).queryAllByRole("row")).toHaveLength(0);
    key("keyDown", 2_000);
    key("keyUp", 2_600);
    press("Escape", 7_600);
    expect(screen.getByTestId("time")).toHaveTextContent("5.00");
  });

  it("waits for the hold time chosen in the settings", async () => {
    const { key } = await setup();
    await screen.findByText("R U R' U'");
    setOption("Time to hold the space bar (seconds):", "1");
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    expect(screen.getByTestId("time")).toHaveTextContent("0.00");
    key("keyDown", 2_000);
    expect(screen.getByTestId("time")).toHaveClass("cue-holding");
    key("keyUp", 3_000);
    key("keyDown", 8_000);
    expect(screen.getByTestId("time")).toHaveTextContent("5.00");
  });

  it("drops a held start when the window loses focus", async () => {
    const { key, at } = await setup();
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    at(1_500);
    act(() => void fireEvent.blur(window));
    key("keyUp", 1_600);
    expect(screen.getByTestId("time")).toHaveTextContent("0.00");
  });

  const readyBars = () => screen.queryAllByTestId("ready-bar");

  it("clears the screen to a 0.00 from the moment space is held, adds a green bar on each side when ready, and brings everything back at the stop", async () => {
    const { key, at } = await setup({}, { [SOLVES_KEY]: savedSolves(10_000, 11_000, 12_000, 13_000, 14_000) });
    const time = screen.getByTestId("time");
    const scramble = await screen.findByText("R U R' U'");
    const rest = [
      scramble,
      screen.getByTestId("solve-list"),
      screen.getByTestId("cube-net"),
      screen.getByText(/^ao5:/),
    ];
    expect(time).toHaveTextContent("14.00");
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      key("keyDown", 1_000);
      expect(time).toHaveTextContent(/^0\.00$/);
      expect(time).toHaveClass("cue-holding");
      expect(readyBars()).toHaveLength(0);
      for (const part of rest) expect(part).not.toBeVisible();
      at(1_350);
      act(() => void vi.advanceTimersByTime(100));
      expect(time).toHaveTextContent(/^0\.00$/);
      expect(time).toHaveClass("cue-ready");
      expect(readyBars()).toHaveLength(2);
      key("keyUp", 1_600);
      expect(readyBars()).toHaveLength(0);
      expect(time).toBeVisible();
      for (const part of rest) expect(part).not.toBeVisible();
      key("keyDown", 5_600);
    } finally {
      vi.useRealTimers();
    }
    expect(time).toHaveTextContent("4.00");
    expect(await screen.findByText("F2 D L'")).toBeVisible();
    expect(screen.getByTestId("solve-list")).toBeVisible();
    expect(screen.getByText(/^ao5:/)).toBeVisible();
  });

  it("brings the screen and the last time back when space is let go too early", async () => {
    const { key } = await setup({}, { [SOLVES_KEY]: savedSolves(10_000) });
    const scramble = await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    expect(scramble).not.toBeVisible();
    key("keyUp", 1_100);
    expect(scramble).toBeVisible();
    expect(screen.getByTestId("time")).toHaveTextContent("10.00");
  });

  it("hides notices while the screen is clear and shows them again after", async () => {
    const { key } = await setup({ solveStore: memorySolveStore({ broken: true }) });
    const notice = await screen.findByRole("alert");
    key("keyDown", 1_000);
    expect(notice).not.toBeVisible();
    key("keyUp", 1_100);
    expect(notice).toBeVisible();
  });

  it("keeps the rest of the screen when 'Clear the screen while timing' is off", async () => {
    const { key } = await setup();
    const scramble = await screen.findByText("R U R' U'");
    setOption("Clear the screen while timing", false);
    key("keyDown", 1_000);
    expect(scramble).toBeVisible();
    key("keyUp", 1_600);
    expect(scramble).toBeVisible();
    expect(screen.getByTestId("solve-list")).toBeVisible();
  });
});

describe("inspection", () => {
  it("is off by default, and once on counts down even while space is held, calling out 8 and 12 seconds", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { key, at, deps } = await setup();
      await screen.findByText("R U R' U'");
      expect(screen.queryByTestId("inspection-icon")).not.toBeInTheDocument();
      setOption("Use WCA inspection:", "up");
      expect(screen.getByTestId("inspection-icon")).toBeInTheDocument();
      key("keyDown", 1_000);
      key("keyUp", 1_100);
      expect(screen.getByTestId("time")).toHaveTextContent(/^15$/);
      at(9_200);
      act(() => void vi.advanceTimersByTime(100));
      expect(deps.speak).toHaveBeenCalledWith("8 seconds", "male", 100);
      key("keyDown", 10_000);
      expect(screen.getByTestId("time")).toHaveTextContent(/^7$/);
      at(13_200);
      act(() => void vi.advanceTimersByTime(100));
      expect(deps.speak).toHaveBeenLastCalledWith("12 seconds", "male", 100);
      key("keyUp", 13_300);
      key("keyDown", 23_300);
      expect(screen.getByTestId("time")).toHaveTextContent("10.00");
      expect(deps.speak).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays silent with the voice set to None", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const { key, at, deps } = await setup({}, { [SETTINGS_KEY]: JSON.stringify({ useIns: "up", voice: "none" }) });
      await screen.findByText("R U R' U'");
      key("keyDown", 1_000);
      key("keyUp", 1_100);
      at(13_500);
      act(() => void vi.advanceTimersByTime(100));
      expect(deps.speak).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("saved data", () => {
  it("keeps solves and settings across a reload", async () => {
    const { solve, store, unmount, deps } = await setup();
    await screen.findByText("R U R' U'");
    solve(1_000, 9_870);
    setOption("Use milliseconds", true);
    unmount();
    await setup({ solveStore: deps.solveStore }, Object.fromEntries(store));
    expect(screen.getByTestId("time")).toHaveTextContent("9.870");
  });

  it("turns round 2's inspection switch into the new setting", async () => {
    const { store } = await setup({}, { "cubemetrics.inspection": "on" });
    await screen.findByText("R U R' U'");
    expect(screen.getByTestId("inspection-icon")).toBeInTheDocument();
    expect(store.has("cubemetrics.inspection")).toBe(false);
  });

  it("skips malformed saved solves and keeps comments", async () => {
    const good = { ms: 9_000, penalty: "OK", scramble: "R", date: 1, comment: "nice" };
    await setup({}, { [SOLVES_KEY]: JSON.stringify([good, { ms: "x" }, null, { ...good, penalty: "??" }]) });
    expect(listRows()).toHaveLength(1);
  });

  it("puts every setting back after Reset is confirmed", async () => {
    const { deps } = await setup(
      {},
      { [SETTINGS_KEY]: JSON.stringify({ useMilli: true }), [SOLVES_KEY]: savedSolves(9_870) },
    );
    const dialog = openSettings();
    fireEvent.click(within(dialog).getByRole("button", { name: "Reset" }));
    expect(deps.confirm).toHaveBeenCalled();
    expect(within(dialog).getByLabelText("Use milliseconds")).not.toBeChecked();
    expect(screen.getByTestId("time")).toHaveTextContent(/^9\.87$/);
  });
});

describe("appearance", () => {
  const root = document.documentElement;
  const painted = (name: string) => root.style.getPropertyValue(name);
  const picture = () => screen.queryByTestId("picture");
  const choose = (group: string, name: string) =>
    fireEvent.click(within(screen.getByRole("group", { name: group })).getByRole("button", { name }));
  function fakeLook(overrides: Partial<LookPlatform> = {}) {
    const changed = new Set<() => void>();
    const computer = { dark: false };
    const look: LookPlatform = {
      dark: () => computer.dark,
      watchDark: (listener) => {
        changed.add(listener);
        return () => void changed.delete(listener);
      },
      picture: vi.fn<LookPlatform["picture"]>(async (file) => file),
      font: vi.fn<LookPlatform["font"]>(async () => () => {}),
      show: vi.fn<LookPlatform["show"]>(() => ({ url: "blob:shown", release: () => {} })),
      ...overrides,
    };
    const setDark = (dark: boolean) =>
      act(() => {
        computer.dark = dark;
        changed.forEach((listener) => listener());
      });
    return { look, setDark };
  }
  const give = async (label: string, name: string) => {
    await act(async () => {
      fireEvent.change(screen.getByLabelText(label), { target: { files: [new File(["x"], name)] } });
    });
  };

  it("starts in today's look, and paints the mode and the accent as they are picked", async () => {
    const { store } = await setup();
    expect(painted("--bg")).toBe("#f4f7fb");
    openSettings();
    choose("Mode", "Dark");
    expect(painted("--bg")).toBe("#0d1420");
    expect(root.style.colorScheme).toBe("dark");
    choose("Mode", "Light");
    choose("Accent colour", "Teal");
    expect(painted("--link")).toBe("#0b7285");
    fireEvent.change(screen.getByLabelText("Your own accent colour"), { target: { value: "#6b0000" } });
    expect(painted("--link")).toBe("#6b0000");
    expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject({ accent: "#6b0000" });
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(painted("--link")).toBe("#1e5bc6");
  });

  it("changes with the computer when it matches the computer", async () => {
    const { look, setDark } = fakeLook();
    await setup({ look }, { [SETTINGS_KEY]: JSON.stringify({ mode: "system" }) });
    expect(painted("--bg")).toBe("#f4f7fb");
    setDark(true);
    expect(painted("--bg")).toBe("#0d1420");
  });

  it("keeps a picture of your own, shows it after a reload, switches it off and on, and removes it", async () => {
    const { look } = fakeLook();
    const { deps, store } = await setup({ look });
    openSettings();
    expect(screen.getByLabelText(/^Fade the picture/)).toBeDisabled();
    const pick = vi.spyOn(screen.getByLabelText<HTMLInputElement>("Picture file"), "click");
    choose("Background", "Your picture");
    expect(pick).toHaveBeenCalledTimes(1);
    expect(picture()).toBeNull();
    await give("Picture file", "sea.jpg");
    expect(picture()).toHaveStyle({ backgroundImage: 'url("blob:shown")' });
    fireEvent.change(screen.getByLabelText(/^Fade the picture/), { target: { value: "20" } });
    expect(painted("--dim")).toBe("20%");
    cleanup();

    await setup({ look, solveStore: deps.solveStore }, Object.fromEntries(store));
    expect(picture()).not.toBeNull();
    openSettings();
    const again = vi.spyOn(screen.getByLabelText<HTMLInputElement>("Picture file"), "click");
    choose("Background", "None");
    expect(picture()).toBeNull();
    choose("Background", "Your picture");
    expect(picture()).not.toBeNull();
    expect(again).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove" })));
    expect(picture()).toBeNull();
    choose("Background", "Your picture");
    expect(again).toHaveBeenCalledTimes(1);
  });

  it("keeps a font of your own", async () => {
    const { look } = fakeLook();
    const { deps, store } = await setup({ look });
    openSettings();
    await give("Font file", "mine.ttf");
    expect(painted("--text")).toContain("CubeMetrics own");
    expect(look.font).toHaveBeenCalledTimes(1);
    cleanup();
    await setup({ look, solveStore: deps.solveStore }, Object.fromEntries(store));
    expect(look.font).toHaveBeenCalledTimes(2);
  });

  it("changes nothing when a file can't be read or kept, and says so", async () => {
    const broken = async () => {
      throw new Error("it can't be read.");
    };
    const { look } = fakeLook({ picture: broken, font: broken });
    await setup({ look });
    openSettings();
    await give("Picture file", "notes.txt");
    expect(screen.getByText("notes.txt was not used: it can't be read.")).toBeInTheDocument();
    await give("Font file", "notes.ttf");
    expect(screen.getByText("notes.ttf was not used: it can't be read.")).toBeInTheDocument();
    expect(picture()).toBeNull();
    expect(painted("--text")).not.toContain("CubeMetrics own");
    cleanup();
    await setup({ look: fakeLook().look, solveStore: memorySolveStore({ videoRoom: 0 }) });
    openSettings();
    await give("Picture file", "sea.jpg");
    expect(screen.getByText(/^sea.jpg was not used: /)).toBeInTheDocument();
    expect(picture()).toBeNull();
  });

  it("goes back to the built-in look when the settings want a picture or font this computer does not have", async () => {
    const { look } = fakeLook();
    const wanted = { background: "own", textFont: "own", mode: "dark" };
    const { store } = await setup({ look }, { [SETTINGS_KEY]: JSON.stringify(wanted) });
    expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject({
      background: "none",
      textFont: "schibsted",
      mode: "dark",
    });
    expect(screen.getByText(/picture and font are not on this computer/)).toBeInTheDocument();
  });
});

describe("menu", () => {
  it("opens from ☰ and closes on Escape or a click outside", async () => {
    await setup();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("button", { name: "Upload video" })).toBeInTheDocument();
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(screen.queryByRole("button", { name: "Upload video" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    fireEvent.click(screen.getByTestId("time"));
    expect(screen.queryByRole("button", { name: "Upload video" })).not.toBeInTheDocument();
  });

  it("keeps the group used last open the next time, and closes when an item is picked", async () => {
    await setup();
    fromMenu("Credits");
    expect(screen.queryByRole("navigation", { name: "Menu" })).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Credits" })).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.getByRole("button", { name: "Credits" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Upload video" })).not.toBeInTheDocument();
  });

  it("offers to install the app only while the browser does", async () => {
    let ready = false;
    const watching = new Set<() => void>();
    const install = {
      ready: () => ready,
      watch: (changed: () => void) => {
        watching.add(changed);
        return () => void watching.delete(changed);
      },
      ask: vi.fn<() => void>(),
    };
    await setup({ install });
    fromMenu("Credits");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByRole("button", { name: "Install app" })).not.toBeInTheDocument();
    ready = true;
    act(() => watching.forEach((changed) => changed()));
    fireEvent.click(screen.getByRole("button", { name: "Install app" }));
    expect(install.ask).toHaveBeenCalledTimes(1);
  });

  it("offers the hands-free setup while the hands-free timer is off, and turns the timer on from there", async () => {
    const { store } = await setup();
    openHandsSetup();
    const dialog = screen.getByRole("dialog", { name: "Hands-free setup" });
    expect(dialog).toHaveTextContent("The hands-free timer is off.");
    fireEvent.click(within(dialog).getByRole("button", { name: "Turn on" }));
    expect(dialog).not.toHaveTextContent("The hands-free timer is off.");
    expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject({ handsFree: true });
  });

  it("opens the solve analysis setup, which says why it can't analyse without the browser's camera tools", async () => {
    await setup();
    fromMenu("Solve analysis");
    const dialog = screen.getByRole("dialog", { name: "Solve analysis" });
    expect(dialog).toHaveTextContent("Solves can't be analysed here");
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("dialog", { name: "Solve analysis" })).not.toBeInTheDocument();
  });

  it("keeps the four analysis files, times the reader once both models are in, and names the setting when slow", async () => {
    const kept = new Map<string, Blob>();
    const reader: { posted: { type: string }[]; heard: (message: FromReader) => void } = {
      posted: [],
      heard: () => {},
    };
    const analysis: AnalysisPlatform = {
      problem: null,
      files: { read: async (file) => kept.get(file) ?? null, write: async (file, data) => void kept.set(file, data) },
      startReader: () => ({
        post: (message) => void reader.posted.push(message),
        listen: (heard) => void (reader.heard = heard),
        stop: () => {},
      }),
      startSearch: () => ({ post: () => {}, listen: () => {}, stop: () => {} }),
      startFollow: () => ({ post: () => {}, listen: () => {}, stop: () => {} }),

      siteFile: async () => null,
      setupFolder: async () => null,
      watchFrames: () => () => {},
    };
    await setup({ analysis });
    fromMenu("Solve analysis");
    const dialog = screen.getByRole("dialog", { name: "Solve analysis" });
    const pick = async (label: string, name: string, content: string) => {
      fireEvent.change(within(dialog).getByLabelText(`Choose ${label}`), {
        target: { files: [new File([content], name)] },
      });
      await within(dialog).findByText(new RegExp(`${name} kept`));
    };
    await pick("Habits file (habits.json)", "habits.json", JSON.stringify({ uses: ["R"], camera: CAMERA }));
    await pick("J Perm list (jperm.json)", "jperm.json", JSON.stringify({ sets: [] }));
    await pick("Reader model (.onnx)", "reader.onnx", "reader bytes");
    await pick("Detector model (.onnx)", "detector.onnx", "detector bytes");
    expect(within(dialog).getAllByText(/: kept/)).toHaveLength(4);
    await waitFor(() => expect(reader.posted.map((m) => m.type)).toEqual(["start"]));
    act(() => reader.heard({ type: "ready", adapter: "test" }));
    expect(reader.posted.map((m) => m.type)).toEqual(["start", "time"]);
    act(() => reader.heard({ type: "timed", ms: 260, frames: 8 }));
    expect(dialog).toHaveTextContent("cannot keep up");
    expect(dialog).toHaveTextContent(
      "Windows Settings, System, Display, Graphics, set this browser to High performance",
    );
    await waitFor(() => expect(kept.has("timing")).toBe(true));
  });

  it("exports every solve as a cstimer file, from the menu or the OPTION dialog", async () => {
    const { solve, deps } = await setup();
    await screen.findByText("R U R' U'");
    solve(1_000, 12_000);
    fromMenu("Export");
    expect(deps.download).toHaveBeenCalledWith(
      expect.stringMatching(/^cstimer_\d{8}_\d{6}\.txt$/),
      expect.stringContaining('"session1":[[[0,12000]'),
    );
    const dialog = openSettings();
    fireEvent.click(within(dialog).getByRole("button", { name: "EXPORT" }));
    expect(deps.download).toHaveBeenCalledTimes(2);
  });

  it("keeps space away from the timer while the menu or a dialog is open", async () => {
    const { key } = await setup();
    await screen.findByText("R U R' U'");
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    key("keyDown", 5_000);
    expect(listRows()).toHaveLength(0);
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    openSettings();
    key("keyDown", 6_000);
    key("keyUp", 6_600);
    expect(screen.getByTestId("time")).toHaveTextContent("0.00");
  });
});

describe("OPTION dialog", () => {
  it("shows cstimer's tabs but colour, and a video tab, and puts the app in fullscreen from its corner arrow", async () => {
    const { deps } = await setup();
    const dialog = openSettings();
    for (const tab of ["global", "appearance", "display", "timer", "scramble", "statistics", "video"]) {
      expect(within(dialog).getByText(tab)).toBeInTheDocument();
    }
    fireEvent.click(within(dialog).getByRole("button", { name: "Fullscreen" }));
    expect(deps.toggleFullscreen).toHaveBeenCalled();
  });

  it("lets a number be typed into a stepper from scratch", async () => {
    await setup();
    const dialog = openSettings();
    const size = within(dialog).getByLabelText("Timer size(1~100)");
    const user = userEvent.setup();
    await user.clear(size);
    await user.type(size, "50");
    await user.tab();
    expect(size).toHaveValue("50");
    expect(cssVar("--timer-size")).toBe("50");
  });

  it("explains a setting from its [?]", async () => {
    await setup();
    const dialog = openSettings();
    fireEvent.click(within(dialog).getAllByRole("button", { name: "[?]" })[0]!);
    expect(within(dialog).getByText(/^Only the time stays, from the moment you hold/)).toBeInTheDocument();
  });

  it("has one look: no colour theme, colours or timer font to pick, and the page sets no colours of its own", async () => {
    await setup();
    const dialog = openSettings();
    expect(within(dialog).queryByText(/^colou?r$/i)).toBeNull();
    expect(within(dialog).queryByLabelText("Select timer's font:")).toBeNull();
    for (const name of ["--bg", "--font", "--board", "--button", "--link", "--pb", "--t1", "--timer-font"])
      expect(cssVar(name)).toBe("");
  });

  it("steps the timer size between 1 and 100", async () => {
    await setup();
    const dialog = openSettings();
    const size = within(dialog).getByLabelText("Timer size(1~100)");
    expect(size).toHaveValue("20");
    fireEvent.click(within(dialog).getByRole("button", { name: "Timer size(1~100) +" }));
    expect(size).toHaveValue("21");
    expect(cssVar("--timer-size")).toBe("21");
    fireEvent.change(size, { target: { value: "500" } });
    fireEvent.blur(size);
    expect(size).toHaveValue("100");
  });

  it("draws smaller decimals and follows the scramble settings", async () => {
    await setup({}, { [SOLVES_KEY]: savedSolves(12_340) });
    await screen.findByText("R U R' U'");
    expect(screen.getByTestId("decimals")).toHaveTextContent("34");
    setOption("Use small font after decimal point", false);
    expect(screen.queryByTestId("decimals")).not.toBeInTheDocument();
    setOption("Alignment of scramble area:", "l");
    expect(screen.getByTestId("scramble")).toHaveStyle({ textAlign: "left" });
  });

  it("writes times in the chosen time format", async () => {
    await setup({}, { [SOLVES_KEY]: savedSolves(61_230) });
    expect(screen.getByTestId("time")).toHaveTextContent("1:01.23");
    setOption("Time format:", "s");
    expect(screen.getByTestId("time")).toHaveTextContent("61.23");
  });

  it("averages with the trimming settings", async () => {
    await setup({}, { [SOLVES_KEY]: savedSolves(1_000, 2_000, 3_000, 4_000, 10_000) });
    expect(screen.getByTestId("current-ao5")).toHaveTextContent("3.00");
    setOption("Number of solves trimmed from the better side:", "0");
    expect(screen.getByTestId("current-ao5")).toHaveTextContent("4.00");
  });

  it("hides the current / best table with 'Show summary before time list' off", async () => {
    await setup({}, { [SOLVES_KEY]: savedSolves(1_000) });
    setOption("Show summary before time list", false);
    expect(screen.queryByTestId("vs-best")).not.toBeInTheDocument();
  });
});

describe("left column", () => {
  it("shows current vs best, finished/total solves and the mean, and ao5/ao12 beside every solve", async () => {
    const solves = JSON.parse(savedSolves(10_000, 11_000, 12_000, 13_000, 14_000)) as { penalty: string }[];
    solves[0]!.penalty = "DNF";
    await setup({}, { [SOLVES_KEY]: JSON.stringify(solves) });
    expect(screen.getByText("solve: 4/5")).toBeInTheDocument();
    expect(screen.getByText("mean: 12.50")).toBeInTheDocument();
    expect(screen.getByTestId("current-single")).toHaveTextContent("14.00");
    expect(screen.getByTestId("best-single")).toHaveTextContent("11.00");
    expect(screen.getByTestId("current-ao5")).toHaveTextContent("13.00");
    expect(screen.getByTestId("current-ao12")).toHaveTextContent("–");
    expect(
      within(listRows()[0]!)
        .getAllByRole("cell")
        .map((c) => c.textContent),
    ).toEqual(["5", "14.00", "13.00", "–"]);
  });

  it("searches by number, time, penalty, scramble, comment and date, and Escape shows all again", async () => {
    const solves = JSON.parse(savedSolves(20_910, 9_000, 20_950)) as Record<string, unknown>[];
    solves[1]!.comment = "PLL skip";
    await setup({}, { [SOLVES_KEY]: JSON.stringify(solves) });
    fireEvent.click(screen.getByRole("button", { name: "Search solves" }));
    const box = screen.getByRole("searchbox");
    expect(box).toHaveFocus();
    const search = (q: string) => {
      fireEvent.change(box, { target: { value: q } });
      return listedNumbers();
    };
    expect(search("2")).toEqual(["3", "2", "1"]);
    expect(search("20.9")).toEqual(["3", "1"]);
    expect(search("S2")).toEqual(["2"]);
    expect(search("pll")).toEqual(["2"]);
    expect(search(formatDate(1_797_484_860).slice(0, 16))).toEqual(["2"]);
    fireEvent.keyDown(box, { code: "Escape", key: "Escape" });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(listedNumbers()).toEqual(["3", "2", "1"]);
  });

  it("lets space type into the search box without starting the timer", async () => {
    const { key } = await setup({}, { [SOLVES_KEY]: savedSolves(1_000) });
    fireEvent.click(screen.getByRole("button", { name: "Search solves" }));
    const box = screen.getByRole("searchbox");
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    expect(screen.getByTestId("time")).not.toHaveClass("cue-ready");
    fireEvent.keyDown(box, { code: "Space", key: " " });
    expect(listRows()).toHaveLength(1);
  });

  it("sorts by a column fastest first, and back to newest first on a second click", async () => {
    await setup({}, { [SOLVES_KEY]: savedSolves(12_000, 9_000, 15_000, 10_000) });
    fireEvent.click(screen.getByRole("columnheader", { name: "time" }));
    expect(listedNumbers()).toEqual(["2", "4", "1", "3"]);
    fireEvent.click(screen.getByRole("columnheader", { name: /time/ }));
    expect(listedNumbers()).toEqual(["4", "3", "2", "1"]);
  });
});

describe("solve popup", () => {
  const twoSolves = () => setup({}, { [SOLVES_KEY]: savedSolves(12_000, 9_000) });
  const openRow = async (n: number) => {
    fireEvent.click(listRows().find((r) => within(r).getAllByRole("cell")[0]!.textContent === String(n))!);
    return showFields(await screen.findByRole("dialog", { name: `Solve No. ${n}` }));
  };

  it("shows the solve's time, scramble and date, and sets its penalty", async () => {
    await twoSolves();
    const popup = await openRow(1);
    expect(within(popup).getByTestId("popup-time")).toHaveTextContent("12.00");
    expect(within(popup).getByRole("textbox", { name: "Scramble" })).toHaveValue("S1");
    expect(within(popup).getByText(formatDate(1_797_484_800))).toBeInTheDocument();
    const penalty = within(popup).getByRole("group", { name: "Penalty" });
    fireEvent.click(within(penalty).getByRole("button", { name: "+2" }));
    expect(within(popup).getByTestId("popup-time")).toHaveTextContent("14.00+");
    expect(within(penalty).getByRole("button", { name: "+2" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(penalty).getByRole("button", { name: "DNF" }));
    expect(screen.getByTestId("best-single")).toHaveTextContent("9.00");
  });

  describe("importing a cstimer file", () => {
    const choose = async (text: string) => {
      const file = new File([text], "cstimer_1.txt", { type: "text/plain" });
      file.text = async () => text;
      await act(async () => {
        fireEvent.change(screen.getByLabelText("File to import"), { target: { files: [file] } });
      });
    };
    const theirs = (...solves: [ms: number, date: number][]) =>
      JSON.stringify({ session1: solves.map(([ms, date]) => [[0, ms], "R U F", "", date]) });

    it("adds the solves in date order after asking, and keeps them", async () => {
      const { deps } = await twoSolves();
      const mine = await deps.solveStore.load();
      await choose(theirs([20_000, mine[0]!.date - 50], [30_000, mine[0]!.date - 100]));
      expect(deps.confirm).toHaveBeenLastCalledWith("Add 2 solves from cstimer_1.txt?");
      expect(listRows().map((r) => within(r).getAllByRole("cell")[1]!.textContent)).toEqual([
        "9.00",
        "12.00",
        "20.00",
        "30.00",
      ]);
      expect(screen.getByRole("alert")).toHaveTextContent("2 solves imported.");
      const kept = await deps.solveStore.load();
      expect(kept).toHaveLength(4);
      expect(new Set(kept.map((s) => s.id)).size).toBe(4);
      cleanup();
      await setup({ solveStore: deps.solveStore });
      expect(within(listRows()[0]!).getAllByRole("cell")[1]).toHaveTextContent("9.00");
    });

    it("adds nothing twice when the same file is chosen again", async () => {
      const { deps } = await twoSolves();
      await choose(theirs([20_000, 100]));
      await choose(theirs([20_000, 100]));
      expect(listRows()).toHaveLength(3);
      expect(deps.confirm).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Nothing new to import. 1 solve already in your list.")).toBeInTheDocument();
    });

    it("changes nothing when the answer is no, or the file is something else", async () => {
      const { deps } = await twoSolves();
      vi.mocked(deps.confirm).mockReturnValueOnce(false);
      await choose(theirs([20_000, 100]));
      await choose("my shopping list");
      expect(listRows()).toHaveLength(2);
      expect(screen.getByRole("alert")).toHaveTextContent(
        "cstimer_1.txt is neither a CubeMetrics backup nor a cstimer export",
      );
    });

    it("takes the solves back out of the list when they could not be saved", async () => {
      const store = memorySolveStore();
      await setup({ solveStore: store }, { [SOLVES_KEY]: savedSolves(12_000, 9_000) });
      store.failAfterAdds(0);
      await choose(theirs([20_000, 100]));
      expect(listRows()).toHaveLength(2);
      expect(screen.getByRole("alert")).toHaveTextContent("The times could not be imported");
    });
  });

  describe("a full backup", () => {
    const chooseFile = async (text: string, name = "cubemetrics_backup_1.json") => {
      const file = new File([text], name, { type: "application/json" });
      file.text = async () => text;
      await act(async () => {
        fireEvent.change(screen.getByLabelText("File to import"), { target: { files: [file] } });
      });
    };
    const analysed = (id: number): AnalysisRecord => ({
      id,
      solveStart: 0,
      inspectionStart: null,
      ms: 12_000,
      penalty: "OK",
      videoStart: null,
      outcome: "full",
      colour: "D",
      hold: [],
      reason: null,
      read: null,
      moves: [{ move: "R", at: 100 }],
      steps: [],
    });
    async function backedUp() {
      const { deps } = await setup(
        {},
        { [SOLVES_KEY]: savedSolves(12_000, 9_000), [SETTINGS_KEY]: JSON.stringify({ timerSize: 30 }) },
      );
      await deps.solveStore.saveAnalysis(analysed(1));
      fromMenu("Full backup");
      await waitFor(() => expect(deps.download).toHaveBeenCalled());
      const [name, text] = vi.mocked(deps.download).mock.lastCall!;
      const saved = { solves: await deps.solveStore.load(), analyses: await deps.solveStore.analyses() };
      cleanup();
      return { name, text: text as string, saved };
    }

    it("comes back exactly in an empty browser, settings included, after asking for each", async () => {
      const { name, text, saved } = await backedUp();
      expect(name).toBe("cubemetrics_backup_20261217_000000.json");
      const { deps, store } = await setup();
      await chooseFile(text);
      expect(vi.mocked(deps.confirm).mock.calls.map(([question]) => question)).toEqual([
        "Add 2 solves from cubemetrics_backup_1.json?",
        "Use the settings from cubemetrics_backup_1.json too? They replace the ones you have now.",
      ]);
      expect(await deps.solveStore.load()).toEqual(saved.solves);
      expect(await deps.solveStore.analyses()).toEqual(saved.analyses);
      expect(listedNumbers()).toEqual(["2", "1"]);
      expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject({ timerSize: 30 });
      expect(screen.getByRole("alert")).toHaveTextContent("2 solves imported. Settings imported.");
    });

    it("adds only what is missing, and an analysis the solve here does not have", async () => {
      const { text } = await backedUp();
      const { deps, store } = await setup(
        {},
        {
          [SOLVES_KEY]: JSON.stringify([
            { ms: 7_000, penalty: "OK", scramble: "mine", date: 1_797_480_000 },
            { ms: 12_000, penalty: "+2", scramble: "S1", date: 1_797_484_800, comment: "changed here" },
          ]),
        },
      );
      vi.mocked(deps.confirm).mockReturnValueOnce(true).mockReturnValueOnce(false);
      await chooseFile(text);
      expect(vi.mocked(deps.confirm).mock.calls[0]![0]).toBe(
        "Add 1 solve and 1 analysis from cubemetrics_backup_1.json? 1 solve already in your list.",
      );
      const kept = await deps.solveStore.load();
      expect(kept.map((s) => [s.id, s.ms])).toEqual([
        [1, 7_000],
        [2, 12_000],
        [3, 9_000],
      ]);
      expect(kept[1]).toMatchObject({ comment: "changed here", penalty: "+2" });
      expect(await deps.solveStore.loadAnalysis(2)).toEqual({ ...analysed(2), penalty: "+2" });
      expect(store.get(SETTINGS_KEY) ?? "{}").not.toContain('"timerSize":30');
      vi.mocked(deps.confirm).mockClear().mockReturnValue(false);
      await chooseFile(text);
      expect(deps.confirm).toHaveBeenCalledTimes(1);
      expect(listRows()).toHaveLength(3);
    });

    it("brings back the trainer's case marks, but keeps a mark made here", async () => {
      const marked = (marks: Record<string, string>) => ({ "cubemetrics.training": JSON.stringify({ marks }) });
      const first = await setup({}, marked({ "PLL Na": "learning", "PLL T": "known" }));
      fromMenu("Full backup");
      await waitFor(() => expect(first.deps.download).toHaveBeenCalled());
      const text = vi.mocked(first.deps.download).mock.lastCall![1] as string;
      cleanup();
      const { deps, store } = await setup({}, marked({ "PLL T": "learning" }));
      await chooseFile(text);
      expect(vi.mocked(deps.confirm).mock.calls[0]![0]).toBe("Add 1 case mark from cubemetrics_backup_1.json?");
      expect(JSON.parse(store.get("cubemetrics.training")!).marks).toEqual({
        "PLL Na": "learning",
        "PLL T": "learning",
      });
    });

    it("says there is nothing new when the solves, analysis and settings are all here", async () => {
      const { text } = await backedUp();
      const { deps } = await setup();
      await chooseFile(text);
      vi.mocked(deps.confirm).mockClear();
      await chooseFile(text);
      expect(deps.confirm).not.toHaveBeenCalled();
      expect(screen.getByText("Nothing new to import. 2 solves already in your list.")).toBeInTheDocument();
    });

    it("changes nothing when the answer is no, the solves can't be written, or the file is from a newer version", async () => {
      const { text } = await backedUp();
      const solveStore = memorySolveStore();
      const { deps, store } = await setup({ solveStore });
      vi.mocked(deps.confirm).mockReturnValueOnce(false);
      await chooseFile(text);
      expect(listRows()).toHaveLength(0);
      solveStore.failAfterAdds(0);
      await chooseFile(text);
      expect(listRows()).toHaveLength(0);
      expect(screen.getByRole("alert")).toHaveTextContent("The times could not be imported");
      expect(store.get(SETTINGS_KEY) ?? "{}").not.toContain('"timerSize":30');
      await chooseFile('{"cubemetrics":2,"solves":[]}');
      expect(screen.getByText(/made by a newer CubeMetrics\. Reload this page/)).toBeInTheDocument();
    });

    it("says so when the backup can't be made", async () => {
      const solveStore = memorySolveStore();
      solveStore.analyses = async () => {
        throw new Error("disk error");
      };
      const { deps } = await setup({ solveStore });
      fromMenu("Full backup");
      expect(await screen.findByText("The backup could not be made: disk error")).toBeInTheDocument();
      expect(deps.download).not.toHaveBeenCalled();
    });
  });

  it("saves a comment, which goes into the export", async () => {
    const { deps } = await twoSolves();
    const popup = await openRow(2);
    fireEvent.change(within(popup).getByLabelText("Comment"), { target: { value: "PLL skip" } });
    expect((await deps.solveStore.load())[1]).toMatchObject({ comment: "PLL skip" });
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    fromMenu("Export");
    expect(deps.download).toHaveBeenCalledWith(expect.any(String), expect.stringContaining('"S2","PLL skip"'));
  });

  it("deletes the solve once confirmed", async () => {
    const { deps } = await twoSolves();
    vi.mocked(deps.confirm).mockReturnValueOnce(false);
    fireEvent.click(within(await openRow(1)).getByRole("button", { name: "Delete" }));
    expect(deps.confirm).toHaveBeenLastCalledWith("Delete this solve?");
    expect(listedNumbers()).toEqual(["2", "1"]);
    fireEvent.click(within(await openRow(1)).getByRole("button", { name: "Delete" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(listedNumbers()).toEqual(["1"]);
  });

  it("copies the solve and opens its scramble on alg.cubing.net", async () => {
    const { deps } = await twoSolves();
    const popup = await openRow(2);
    fireEvent.click(within(popup).getByRole("button", { name: "Copy" }));
    expect(deps.clipboard).toHaveBeenCalledWith(expect.stringContaining("9.00   S2"));
    fireEvent.click(within(popup).getByRole("link", { name: "Scramble" }));
    expect(deps.openUrl).toHaveBeenCalledWith("https://alg.cubing.net/?setup=S2");
  });

  it("retries the solve's scramble, and a scramble the net can't read doesn't break the page", async () => {
    const { deps, solve } = await twoSolves();
    await screen.findByText("R U R' U'");
    fireEvent.click(within(await openRow(1)).getByRole("button", { name: "Retry scramble" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("scramble")).toHaveTextContent(/^S1$/);
    solve(1_000, 8_000);
    expect(listedNumbers()).toEqual(["3", "2", "1"]);
    expect((await deps.solveStore.load()).map((s) => s.scramble)).toEqual(["S1", "S2", "S1"]);
  });

  it("closes with OK, Escape or a click outside", async () => {
    await twoSolves();
    const popup = await openRow(1);
    fireEvent.click(within(popup).getByRole("button", { name: "OK" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await openRow(1);
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await openRow(1);
    fireEvent.click(screen.getByTestId("overlay"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("opens during a hold or inspection, cancelling it, but not during a solve", async () => {
    const { key } = await setup(
      {},
      { [SOLVES_KEY]: savedSolves(12_000), [SETTINGS_KEY]: JSON.stringify({ useIns: "up", clearScreen: false }) },
    );
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    key("keyUp", 1_100);
    expect(screen.getByTestId("time")).toHaveTextContent("15");
    await openRow(1);
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(screen.getByTestId("time")).toHaveTextContent("12.00");
    key("keyDown", 2_000);
    key("keyUp", 2_100);
    key("keyDown", 3_000);
    key("keyUp", 3_600);
    fireEvent.click(listRows()[0]!);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("the trainer", () => {
  const list = () => screen.getByRole("complementary", { name: "What to train" });
  const thisCase = () => screen.getByRole("complementary", { name: "This case" });
  const tab = (name: string) =>
    fireEvent.click(within(screen.getByRole("navigation", { name: "Practice" })).getByRole("button", { name }));
  const press = (name: string | RegExp, within_ = list()) =>
    fireEvent.click(within(within_).getByRole("button", { name }));
  const pickOnly = (tabName: string, key: RegExp) => {
    tab(tabName);
    press(key);
  };
  const scramble = () => screen.getByTestId("scramble").textContent;
  const scrambled = () => waitFor(() => expect(scramble()).toMatch(/^[URFDLB2' ]+$/));
  const rows = () =>
    within(list())
      .queryAllByRole("button", { name: /(solves yet|turn \d)/ })
      .map((row) => row.querySelector("b")!.textContent);

  const T = "R U R' U' R' F R2 U' R' U' R U R' F'";
  const solveOf = (id: number) => ({
    id,
    ms: 9_000,
    penalty: "OK" as const,
    scramble: "R",
    date: 1_797_484_800 + id,
  });
  const analysed = (id: number, key: string, moves: string, turn: number): AnalysisRecord => {
    const made = moves.split(" ");
    return {
      ...analysisFor(solveOf(id), 0, null),
      outcome: "full",
      colour: "D",
      moves: made.map((move, i) => ({ move, at: 500 + (turn * i) / (made.length - 1) })),
      steps: [{ name: "pll", start: 0, first: 500, end: 500 + turn, case: key, whole: null }],
    };
  };
  const storeWith = async (...records: AnalysisRecord[]) => {
    const solveStore = memorySolveStore();
    for (const record of records) await solveStore.add(solveOf(record.id), record);
    return solveStore;
  };

  it("takes the place of the solves, and the Timer tab gives them back untouched", async () => {
    const { solve, deps } = await setup({}, { [SOLVES_KEY]: savedSolves(12_000) });
    await screen.findByText("R U R' U'");
    fromMenu("Practice");
    expect(screen.queryByRole("complementary", { name: "Statistics" })).not.toBeInTheDocument();
    expect(screen.queryByTestId("cube-net")).not.toBeInTheDocument();
    pickOnly("PLL", /^PLL T /);
    await scrambled();
    solve(1_000, 2_500);
    expect(screen.getByTestId("time")).toHaveTextContent("2.50");
    expect(screen.getByText("This training: 2.50 mean")).toBeInTheDocument();
    await scrambled();
    tab("Timer");
    expect(screen.getByTestId("scramble")).toHaveTextContent(/^R U R' U'$/);
    expect(screen.getByTestId("time")).toHaveTextContent("12.00");
    expect(listRows()).toHaveLength(1);
    expect(await deps.solveStore.load()).toHaveLength(1);
  });

  it("shows the case and its moves after the try, or before it while Show moves is on, which it remembers", async () => {
    const { solve, store } = await setup();
    fromMenu("Practice");
    pickOnly("PLL", /^PLL T /);
    await scrambled();
    expect(thisCase()).not.toHaveTextContent("PLL T");
    solve(1_000, 1_900);
    const last = await screen.findByRole("region", { name: "Last try" });
    expect(within(last).getByRole("heading", { name: "PLL T" })).toBeInTheDocument();
    expect(last).toHaveTextContent(`Moves${T}`);
    expect(last).toHaveTextContent("Whole time1.90");
    expect(last).toHaveTextContent("In solvesnot met yet");
    expect(within(last).getByRole("link")).toHaveAttribute("href", "https://jperm.net/algs/pll");
    const next = screen.getByRole("region", { name: "Next try" });
    expect(next).not.toHaveTextContent("PLL T");
    await scrambled();
    fireEvent.click(within(thisCase()).getByRole("switch", { name: "Show moves" }));
    expect(next).toHaveTextContent(`Moves${T}`);
    expect(last).toHaveTextContent("Last try: PLL T");
    expect(JSON.parse(store.get("cubemetrics.training")!)).toMatchObject({ showMoves: true });
  });

  it("offers the slowest cases first, and all of them come up while none is picked", async () => {
    const solveStore = await storeWith(analysed(1, "PLL T", "R U", 1_200), analysed(2, "PLL E", "R U", 2_400));
    const { store } = await setup({ solveStore });
    fromMenu("Practice");
    await waitFor(() => expect(rows()).toEqual(["PLL E", "PLL T"]));
    expect(list()).toHaveTextContent("PLL E look 0.5, turn 2.4 2.90");
    expect(within(list()).getByRole("status")).toHaveTextContent("None picked: all 2 come up");
    await scrambled();
    expect(JSON.parse(store.get("cubemetrics.training")!)).toMatchObject({ list: "slowest", picked: [] });
  });

  it("asks for a case when there are no solves to find the slowest in", async () => {
    await setup();
    fromMenu("Practice");
    await scrambled();
    tab("Slowest");
    expect(scramble()).toBe("Pick a case to train");
    expect(screen.queryByRole("button", { name: "Next scramble" })).not.toBeInTheDocument();
  });

  it("changes the scramble to the list that is opened, and keeps what was picked in each", async () => {
    const { solve } = await setup();
    fromMenu("Practice");
    pickOnly("F2L", /^F2L 4 /);
    fireEvent.click(within(thisCase()).getByRole("switch", { name: "Show moves" }));
    await scrambled();
    const next = () => within(screen.getByRole("region", { name: "Next try" })).getByRole("heading", { level: 2 });
    expect(next()).toHaveTextContent(/^F2L 4$/);
    solve(1_000, 2_000);
    await scrambled();
    tab("OLL");
    await waitFor(() => expect(next()).toHaveTextContent(/^OLL \d+$/));
    press(/^OLL 21 /);
    await waitFor(() => expect(next()).toHaveTextContent(/^OLL 21$/));
    tab("PLL");
    await waitFor(() => expect(next()).toHaveTextContent(/^PLL \w+$/));
    tab("F2L");
    await waitFor(() => expect(next()).toHaveTextContent(/^F2L 4$/));
    expect(within(list()).getByRole("status")).toHaveTextContent(/^Picked 1$/);
  });

  it("moves a picked case to the top, and has one button that selects all or clears", async () => {
    await setup();
    fromMenu("Practice");
    pickOnly("PLL", /^PLL T /);
    expect(rows().slice(0, 2)).toEqual(["PLL T", "PLL Aa"]);
    press("Select all");
    expect(within(list()).getByRole("status")).toHaveTextContent(/^Picked 21$/);
    press("Clear");
    expect(within(list()).getByRole("status")).toHaveTextContent("None picked: all 21 come up");
    expect(rows().slice(0, 2)).toEqual(["PLL Aa", "PLL Ab"]);
  });

  it("marks all that is shown at once, and Ctrl+Z or Undo takes back one change at a time", async () => {
    const { store } = await setup();
    const marks = () => JSON.parse(store.get("cubemetrics.training")!).marks as Record<string, string>;
    const undoKey = () => act(() => void fireEvent.keyDown(window, { code: "KeyZ", key: "z", ctrlKey: true }));
    fromMenu("Practice");
    tab("PLL");
    const all = () => within(list()).getByRole("group", { name: "Mark all shown" });
    expect(within(all()).getByRole("button", { name: "Undo" })).toBeDisabled();
    press("Learning: PLL T");
    press("Known", all());
    expect(Object.values(marks())).toEqual(Array(21).fill("known"));
    press("Known 21", within(list()).getByRole("group", { name: "Show" }));
    press("No mark", all());
    expect(marks()).toEqual({});
    undoKey();
    expect(Object.keys(marks())).toHaveLength(21);
    press("Undo", all());
    expect(marks()).toEqual({ "PLL T": "learning" });
    undoKey();
    undoKey();
    expect(marks()).toEqual({});
  });

  it("keeps every practice time per case, shows best and mean, and undoes a delete", async () => {
    const { solve, store } = await setup();
    fromMenu("Practice");
    pickOnly("PLL", /^PLL T /);
    for (const [at, ms] of [
      [1_000, 2_000],
      [10_000, 1_500],
      [20_000, 100],
    ] as const) {
      await scrambled();
      solve(at, ms);
    }
    tab("My times");
    const times = screen.getByRole("dialog", { name: "Practice times" });
    const row = () => within(times).getByRole("row", { name: /^PLL T/ });
    expect(row()).toHaveTextContent("PLL T30.101.20–");
    press("Delete 0.10", times);
    expect(row()).toHaveTextContent("PLL T21.501.75–");
    act(() => void fireEvent.keyDown(window, { code: "KeyZ", key: "z", ctrlKey: true }));
    expect(row()).toHaveTextContent("PLL T30.10");
    press("OLL", times);
    expect(times).toHaveTextContent("No times here yet");
    cleanup();
    await setup({}, Object.fromEntries(store));
    fromMenu("Practice");
    await scrambled();
    tab("My times");
    expect(screen.getByRole("list", { name: "Times for PLL T" })).toHaveTextContent("1.50");
  });

  it("marks a case on its row, filters by the mark, and selects all of what is shown", async () => {
    const { store } = await setup();
    fromMenu("Practice");
    tab("PLL");
    press("Learning: PLL Na");
    press("Learning: PLL Nb");
    press("Known: PLL T");
    const show = within(list()).getByRole("group", { name: "Show" });
    press("Learning 2", show);
    expect(rows()).toEqual(["PLL Na", "PLL Nb"]);
    press("Select all");
    press("Known 1", show);
    expect(rows()).toEqual(["PLL Na", "PLL Nb", "PLL T"]);
    expect(JSON.parse(store.get("cubemetrics.training")!)).toMatchObject({
      list: "PLL",
      picked: ["PLL Na", "PLL Nb"],
      marks: { "PLL Na": "learning", "PLL Nb": "learning", "PLL T": "known" },
    });
  });

  it("opens the list full screen, sorted by mark, and closes it with Escape", async () => {
    await setup();
    fromMenu("Practice");
    tab("PLL");
    press("Known: PLL T");
    press("Show the list full screen");
    const board = screen.getByRole("dialog", { name: "All cases" });
    const section = (name: string) => within(board).getByRole("region", { name });
    expect(within(section("Known")).getAllByRole("listitem")).toHaveLength(1);
    press("Learning", within(section("Not marked")).getByRole("group", { name: "Mark PLL E" }));
    expect(section("Learning")).toHaveTextContent("PLL E");
    press("Select all, Learning", board);
    press("PLL T", board);
    expect(within(board).getByRole("status")).toHaveTextContent("Picked 2");
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "All cases" })).not.toBeInTheDocument();
    expect(rows().slice(0, 2)).toEqual(["PLL E", "PLL T"]);
  });

  it("shows the user's own moves after two solves with them, and suggests the listed ones if those are better", async () => {
    const long = `${T} ${T} ${T}`;
    const solveStore = await storeWith(analysed(1, "PLL T", long, 9_000), analysed(2, "PLL T", long, 9_000));
    await setup({ solveStore });
    fromMenu("Practice");
    await waitFor(() => expect(rows()).toEqual(["PLL T"]));
    await scrambled();
    fireEvent.click(within(thisCase()).getByRole("switch", { name: "Show moves" }));
    expect(thisCase()).toHaveTextContent(`Your moves${long}`);
    expect(thisCase()).toHaveTextContent(`Suggested: 28 turns fewer${T}`);
  });

  it("trains the cross with a scramble that has a short one, shown after the try", async () => {
    const scrambles = ["U", "R2 F D' L2 B' R F2 U L' D2 R B D F' L", "F2 R", "D R2"];
    const { solve } = await setup({ nextScramble: async () => scrambles.shift() ?? "F2 R" });
    fromMenu("Practice");
    tab("Cross");
    press("5", within(list()).getByRole("group", { name: "Longest cross" }));
    await scrambled();
    solve(1_000, 3_000);
    const last = await screen.findByRole("region", { name: "Last try" });
    expect(last).toHaveTextContent(/Shortest cross[URFDLB]/);
    expect(within(last).queryByRole("link")).not.toBeInTheDocument();
  });

  it("gives the same case again when asked, and goes back to an earlier scramble", async () => {
    let made = 0;
    const { solve } = await setup({ scrambleTo: async () => `R U F${["", "2", "'"][made++ % 3]!}` });
    fromMenu("Practice");
    pickOnly("OLL", /^OLL 21 /);
    press(/^OLL 22 /);
    fireEvent.click(within(thisCase()).getByRole("switch", { name: "Show moves" }));
    await scrambled();
    const next = screen.getByRole("region", { name: "Next try" });
    const first = [scramble(), within(next).getByRole("heading", { level: 2 }).textContent];
    solve(1_000, 2_000);
    await scrambled();
    press("Same again", await screen.findByRole("region", { name: "Last try" }));
    await waitFor(() => expect(within(next).getByRole("heading", { level: 2 })).toHaveTextContent(first[1]!));
    fireEvent.click(screen.getByRole("button", { name: "Previous scramble" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous scramble" }));
    expect([scramble(), within(next).getByRole("heading", { level: 2 }).textContent]).toEqual(first);
    expect(screen.getByRole("button", { name: "Previous scramble" })).toBeDisabled();
  });
});

describe("the recap", () => {
  const YESTERDAY = new Date(2026, 11, 16, 12).getTime() / 1000;
  const NOW = new Date(2026, 11, 17, 12).getTime() / 1000;
  const solvesOf = (yesterday: number[], today: number[]) =>
    [...yesterday.map((ms) => ({ ms, date: YESTERDAY })), ...today.map((ms) => ({ ms, date: NOW }))].map((s, i) => ({
      ...s,
      id: i + 1,
      date: s.date + i,
      penalty: "OK" as const,
      scramble: "R",
    }));
  const T = "R U R' U' R' F R2 U' R' U' R U R' F'".split(" ");
  const lookedFor = (look: number): Partial<AnalysisRecord> => ({
    outcome: "full",
    colour: "D",
    moves: T.map((move, i) => ({ move, at: look + i * 100 })),
    steps: [{ name: "pll", start: 0, first: look, end: look + 1_300, case: "PLL T", whole: null }],
  });
  const storeWith = async (solves: ReturnType<typeof solvesOf>, looks: number[] = []) => {
    const solveStore = memorySolveStore();
    for (const [i, solve] of solves.entries()) {
      const look = looks[i];
      const found = look === undefined ? {} : lookedFor(look);
      await solveStore.add(solve, { ...analysisFor(solve, 0, null), ...found });
    }
    return solveStore;
  };
  const openRecap = async () => {
    fireEvent.click(screen.getByRole("button", { name: "Recap" }));
    return screen.findByRole("region", { name: "Recap" });
  };
  const inRecap = () => within(screen.getByRole("region", { name: "Recap" }));

  it("has no button until there is a solve", async () => {
    const { solve } = await setup();
    await screen.findByText("R U R' U'");
    expect(screen.queryByRole("button", { name: "Recap" })).not.toBeInTheDocument();
    solve(1_000, 12_000);
    expect(screen.getByRole("button", { name: "Recap" })).toBeInTheDocument();
  });

  it("opens on today's solves every time, with the last 25 and 50 a click away", async () => {
    await setup({ solveStore: await storeWith(solvesOf(Array<number>(30).fill(15_000), [14_000, 13_000])) });
    await openRecap();
    expect(await screen.findByText(/^2 solves today/)).toHaveTextContent(
      "2 solves today, average 13.50, 1.50 faster than your usual 15.00.",
    );
    expect(inRecap().getByRole("button", { name: "Today, 2" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(inRecap().getByRole("button", { name: "Last 25" }));
    expect(inRecap().getByText(/^Your last 25 solves/)).toBeInTheDocument();
    fireEvent.click(inRecap().getByRole("button", { name: "Last 50" }));
    expect(inRecap().getByText(/^Your last 32 solves/)).toHaveTextContent("Your last 32 solves, average 14.91.");
    fireEvent.click(inRecap().getByRole("button", { name: "Close recap" }));
    await openRecap();
    expect(await screen.findByText(/^2 solves today/)).toBeInTheDocument();
  });

  it("shows where time was lost, and opens the solve where it was worst over the recap", async () => {
    const { press } = await setup({ solveStore: await storeWith(solvesOf([], [9_000, 9_500, 9_000]), [900, 1_500]) });
    await openRecap();
    const graph = await screen.findByRole("region", { name: "Time lost in each step" });
    expect(graph).toHaveTextContent("0.90 s per solve in all.");
    expect(graph).toHaveTextContent("The camera read 2 of these 3 solves.");
    const rows = within(graph).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      ...["Cross", "Pair 1", "Pair 2", "Pair 3", "Pair 4", "OLL"].map((name) => `${name}not seen`),
      "PLL0.90\u00a0srecognition",
    ]);
    const loss = screen.getByRole("region", { name: "Biggest losses" });
    expect(loss).toHaveTextContent("PLL: recognitionYou look for 1.20 s on average. A quick look takes 0.3 s.");
    fireEvent.click(within(loss).getByRole("button", { name: "See solve 2, where it took 1.50\u00a0s" }));
    expect(await screen.findByRole("dialog", { name: /Solve No\. 2/ })).toBeInTheDocument();
    press("Escape", 100);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Recap" })).toBeInTheDocument();
    press("Escape", 200);
    expect(screen.queryByRole("region", { name: "Recap" })).not.toBeInTheDocument();
  });

  it("gives a step the same loss as the strip under the timer and Fix first in the solve", async () => {
    const [solve] = solvesOf([], [9_000]);
    const made = ["U", ...T, "U2"];
    const moves = made.map((move, i) => ({ move, at: 900 + i * 100 + (i > 7 ? 700 : 0) }));
    const end = moves.at(-1)!.at;
    const solveStore = memorySolveStore();
    await solveStore.add(solve!, {
      ...analysisFor(solve!, 0, null),
      ...lookedFor(900),
      moves,
      steps: [{ name: "pll", start: 0, first: 900, end, case: "PLL T", whole: null }],
    });
    await setup({ solveStore });
    const strip = await screen.findByRole("region", { name: "Last solve" });
    expect(strip).toHaveTextContent("gain 1.10 s");
    fireEvent.click(within(strip).getByRole("button", { name: /^gain/ }));
    const fix = await screen.findByRole("group", { name: "Fix first" });
    expect(within(fix).getByRole("button")).toHaveTextContent("PLL \u22121.1 s");
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    await openRecap();
    expect(await screen.findByRole("region", { name: "Biggest losses" })).toHaveTextContent("1.10 sPLL: recognition");
  });

  it("starts the drill in the trainer with only those cases picked", async () => {
    const { store } = await setup(
      { solveStore: await storeWith(solvesOf([], [9_000]), [900]) },
      { "cubemetrics.training": JSON.stringify({ list: "OLL", picked: ["OLL 21"] }) },
    );
    await openRecap();
    const drill = await screen.findByRole("region", { name: "Practice next" });
    expect(drill).toHaveTextContent("PLL TThe PLL cases you were slowest to recognize");
    fireEvent.click(within(drill).getByRole("button", { name: "Start" }));
    expect(screen.queryByRole("region", { name: "Recap" })).not.toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: "What to train" })).toHaveTextContent("Picked 1");
    await waitFor(() => expect(screen.getByTestId("scramble")).toHaveTextContent(/^[URFDLB2' ]+$/));
    expect(JSON.parse(store.get("cubemetrics.training")!)).toMatchObject({ list: "PLL", picked: ["PLL T"] });
  });

  it("uses only times without the camera, and offers no drill", async () => {
    const times = [14_000, 14_000, 14_000, 14_000, 14_000, 19_000];
    await setup({ solveStore: await storeWith(solvesOf([], times)) });
    await openRecap();
    const cost = await screen.findByRole("region", { name: "What cost you time" });
    expect(cost).toHaveTextContent("0.83 sOne slow solve");
    expect(cost).toHaveTextContent("Solve 6 took much longer than the rest. Without it your average is 14.00.");
    expect(inRecap().queryByRole("region", { name: "Practice next" })).not.toBeInTheDocument();
    expect(inRecap().queryByRole("region", { name: "Time lost in each step" })).not.toBeInTheDocument();
    expect(inRecap().getByText(/^With the camera on/)).toBeInTheDocument();
  });

  it("says so when there are no solves today", async () => {
    await setup({ solveStore: await storeWith(solvesOf([15_000], [])) });
    await openRecap();
    expect(await screen.findByText("No solves today yet.")).toBeInTheDocument();
  });

  it("keeps the timer still while it is open", async () => {
    const { solve } = await setup({ solveStore: await storeWith(solvesOf([], [9_000])) });
    await openRecap();
    solve(1_000, 5_000);
    expect(listRows()).toHaveLength(1);
  });
});

describe("the arrows beside the scramble", () => {
  const arrow = (name: string) => screen.getByRole("button", { name: `${name} scramble` });
  const scramble = () => screen.getByTestId("scramble");

  it("skip to a new scramble and go back to earlier ones", async () => {
    await setup();
    await screen.findByText("R U R' U'");
    expect(arrow("Previous")).toBeDisabled();
    fireEvent.click(arrow("Next"));
    await screen.findByText("F2 D L'");
    fireEvent.click(arrow("Previous"));
    expect(scramble()).toHaveTextContent(/^R U R' U'$/);
    fireEvent.click(arrow("Next"));
    expect(scramble()).toHaveTextContent(/^F2 D L'$/);
  });

  it("lead to a solve with the scramble shown, and a new one after it", async () => {
    const { solve, deps } = await setup();
    await screen.findByText("R U R' U'");
    fireEvent.click(arrow("Next"));
    await screen.findByText("F2 D L'");
    fireEvent.click(arrow("Previous"));
    solve(1_000, 9_000);
    await screen.findByText("B R2 U");
    expect(await deps.solveStore.load()).toMatchObject([{ scramble: "R U R' U'" }]);
  });

  it("do nothing while the timer runs", async () => {
    const { key } = await setup();
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    fireEvent.click(document.querySelector('[aria-label="Next scramble"]')!);
    expect(scramble()).toHaveTextContent(/^R U R' U'$/);
    key("keyDown", 5_000);
    key("keyUp", 5_100);
    expect(await screen.findByText("F2 D L'")).toBeInTheDocument();
  });
});

describe("solve analysis", () => {
  const openRow = async (n: number) => {
    fireEvent.click(listRows().find((r) => within(r).getAllByRole("cell")[0]!.textContent === String(n))!);
    return showFields(await screen.findByRole("dialog", { name: `Solve No. ${n}` }));
  };
  const analysed = (id: number, first: number, end: number) => ({
    id,
    solveStart: id * 60_000,
    inspectionStart: null,
    ms: end,
    penalty: "OK" as const,
    videoStart: null,
    outcome: "full" as const,
    colour: "U" as const,
    hold: [],
    reason: null,
    read: null,
    moves: [
      { move: "R", at: 400 },
      { move: "U", at: first },
    ],
    steps: [
      { name: "cross" as const, start: 0, first: 400, end: 2000, case: null, whole: null },
      { name: "pll" as const, start: 2000, first, end, case: "PLL T", whole: null },
    ],
  });

  async function twoAnalysed() {
    const solveStore = memorySolveStore();
    const solve = (id: number) => ({
      id,
      ms: 9_000,
      penalty: "OK" as const,
      scramble: `S${id}`,
      date: 1_797_484_800 + id,
    });
    await solveStore.add(solve(1), analysed(1, 3_000, 4_400));
    await solveStore.add(
      { ...solve(2), video: { id: "solve-2", bytes: 3, type: "video/webm" } },
      analysed(2, 2_800, 4_600),
    );
    await solveStore.saveVideo("solve-2", new Blob(["abc"], { type: "video/webm" }));
    const release = vi.fn<() => void>();
    const app = await setup({
      solveStore,
      openVideoFile: vi.fn<Platform["openVideoFile"]>((file) => ({ url: `blob:${file.name}`, release })),
    });
    return { ...app, release };
  }

  it("shows a solve's saved video with its costliest step, averaged over earlier solves", async () => {
    const { release } = await twoAnalysed();
    const popup = await openRow(2);
    await waitFor(() => expect(within(popup).getByRole("button", { name: "Show" })).toBeEnabled());
    fireEvent.click(within(popup).getByRole("button", { name: "Show" }));
    const picked = within(popup).getByRole("region", { name: "Picked step" });
    expect(within(picked).getByRole("heading")).toHaveTextContent("PLL T perm 2.60");
    expect(within(picked).getByText("1.00 recognition, 1.40 turning")).toBeInTheDocument();
    expect(popup.querySelector("video")).toHaveAttribute("src", "blob:solve-2");
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("offers a better algorithm for a step's case once the J Perm list is kept, and remembers its speed", async () => {
    const solveStore = memorySolveStore();
    const record = analysed(1, 3_000, 4_400);
    await solveStore.add(
      { id: 1, ms: 9_000, penalty: "OK", scramble: "S1", date: 1_797_484_801 },
      { ...record, steps: [record.steps[0]!, { ...record.steps[1]!, name: "oll", case: "OLL 27" }] },
    );
    const list = { sets: [{ name: "OLL", cases: [{ name: "27", alg: "R U R' U R U2 R'" }] }] };
    const analysis: AnalysisPlatform = {
      problem: null,
      files: {
        read: async (file) => (file === "algorithms" ? new Blob([JSON.stringify(list)]) : null),
        write: async () => {},
      },
      startReader: () => ({ post: () => {}, listen: () => {}, stop: () => {} }),
      startSearch: () => ({ post: () => {}, listen: () => {}, stop: () => {} }),
      startFollow: () => ({ post: () => {}, listen: () => {}, stop: () => {} }),

      siteFile: async () => null,
      setupFolder: async () => null,
      watchFrames: () => () => {},
    };
    const { store } = await setup({ solveStore, analysis });
    const popup = await openRow(1);
    await openAnalysis(popup);
    const better = () => within(popup).getByRole("button", { name: "Better" });
    await waitFor(() => expect(better()).toBeEnabled());
    const picked = within(popup).getByRole("region", { name: "Picked step" });
    expect(within(picked).getByText("Better").nextElementSibling).toHaveTextContent("R U R' U R U2 R'");
    fireEvent.click(better());
    const speed = () => within(popup).getByRole("slider", { name: "Speed of Better" });
    expect(speed()).toHaveValue("5");
    fireEvent.change(speed(), { target: { value: "8" } });
    expect(speed()).toHaveValue("8");
    expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject({ betterTps: 8 });
  });

  it("shows the steps without a video, and neither for a solve timed without the camera", async () => {
    const { solve } = await twoAnalysed();
    const first = await openRow(1);
    await openAnalysis(first);
    const picked = within(first).getByRole("region", { name: "Picked step" });
    expect(within(picked).getByRole("heading")).toHaveTextContent("PLL T perm 2.40");
    expect(first.querySelector("video")).toBeNull();
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    await screen.findByText("R U R' U'");
    solve(1_000, 8_000);
    const timed = await openRow(3);
    await act(async () => {});
    expect(within(timed).queryByRole("region", { name: "Picked step" })).toBeNull();
    expect(within(timed).queryByRole("slider")).toBeNull();
  });
});

describe("Current Round Statistics", () => {
  const fiveSolves = () => setup({}, { [SOLVES_KEY]: savedSolves(10_000, 11_000, 12_000, 13_000, 9_000, 20_000) });

  it("lists the solves behind a current value as selected, read-only text", async () => {
    await fiveSolves();
    fireEvent.click(screen.getByTestId("current-ao5"));
    const text = screen.getByRole("textbox", { name: "Current Round Statistics" }) as HTMLTextAreaElement;
    expect(text).toHaveAttribute("readonly");
    expect(text.value).toBe(
      "Generated by CubeMetrics on 2026-12-17\navg of 5: 12.00\n\nTime List:\n" +
        "1. 11.00   S2 \n2. 12.00   S3 \n3. 13.00   S4 \n4. (9.00)   S5 \n5. (20.00)   S6",
    );
    expect([text.selectionStart, text.selectionEnd]).toEqual([0, text.value.length]);
  });

  it("lists the best window, opens from the ao5 line under the time, and leaves '–' unclickable", async () => {
    await fiveSolves();
    fireEvent.click(screen.getByTestId("best-ao5"));
    expect(screen.getByRole("textbox", { name: "Current Round Statistics" })).toHaveValue(
      "Generated by CubeMetrics on 2026-12-17\navg of 5: 11.00\n\nTime List:\n" +
        "1. 10.00   S1 \n2. 11.00   S2 \n3. 12.00   S3 \n4. (13.00)   S4 \n5. (9.00)   S5",
    );
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    fireEvent.click(average("ao5: 12.00"));
    expect(screen.getByRole("dialog", { name: "Current Round Statistics" })).toBeInTheDocument();
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    fireEvent.click(screen.getByTestId("current-ao12"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("copies the text and exports the solves as CSV", async () => {
    const { deps } = await fiveSolves();
    fireEvent.click(screen.getByTestId("current-mo3"));
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    expect(deps.clipboard).toHaveBeenCalledWith(expect.stringContaining("mean of 3: 14.00"));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    expect(deps.download).toHaveBeenCalledWith(
      expect.stringMatching(/^csTimerExport_\d{8}_\d{6}\.csv$/),
      expect.stringMatching(/^No\.;Time;Comment;Scramble;Date;P\.1\r\n1;13\.00;;S4;/),
    );
  });

  it("names both export files after the injected clock, not the system clock", async () => {
    const { deps } = await setup(
      { today: () => new Date(2026, 11, 17, 9, 5, 7) },
      { [SOLVES_KEY]: savedSolves(10_000, 11_000, 12_000) },
    );
    fireEvent.click(screen.getByTestId("current-mo3"));
    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    fromMenu("Export");
    expect(vi.mocked(deps.download).mock.calls.map(([name]) => name)).toEqual([
      "csTimerExport_20261217_090507.csv",
      "cstimer_20261217_090507.txt",
    ]);
  });

  it("prints what the statistics settings ask for", async () => {
    await fiveSolves();
    setOption("Print scramble(s) in statistics", false);
    fireEvent.click(screen.getByTestId("current-mo3"));
    expect(screen.getByRole("textbox", { name: "Current Round Statistics" })).toHaveValue(
      "Generated by CubeMetrics on 2026-12-17\nmean of 3: 14.00\n\nTime List:\n13.00, 9.00, 20.00",
    );
  });
});

describe("timer and open things", () => {
  it("won't open statistics or the menu during a solve, and a hold or inspection is cancelled first", async () => {
    const { key } = await setup(
      {},
      {
        [SOLVES_KEY]: savedSolves(10_000, 11_000, 12_000, 13_000, 14_000),
        [SETTINGS_KEY]: JSON.stringify({ clearScreen: false }),
      },
    );
    await screen.findByText("R U R' U'");
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    fireEvent.click(average("ao5: 12.00"));
    fireEvent.click(screen.getByTestId("best-ao5"));
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Settings" })).not.toBeInTheDocument();
    key("keyDown", 6_600);
    expect(screen.getByTestId("time")).toHaveTextContent("5.00");

    key("keyDown", 10_000);
    fireEvent.click(screen.getByRole("button", { name: "Menu" }));
    key("keyUp", 10_600);
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    expect(screen.getByTestId("time")).not.toHaveClass("cue-ready");
    key("keyDown", 11_000);
    key("keyUp", 11_100);
    expect(screen.getByTestId("time")).toHaveTextContent("5.00");
  });
});

describe("cube net", () => {
  it("draws the scrambled cube as a net", async () => {
    await setup({ nextScramble: async () => "R" });
    await screen.findByText("R");
    const net = screen.getByTestId("cube-net");
    const stickers = "URFDLB"
      .split("")
      .map((face) =>
        Array.from(net.querySelectorAll(`[data-face="${face}"] [data-color]`), (el) =>
          el.getAttribute("data-color"),
        ).join(""),
      )
      .join("");
    expect(stickers).toBe("UUFUUFUUF" + "RRRRRRRRR" + "FFDFFDFFD" + "DDBDDBDDB" + "LLLLLLLLL" + "UBBUBBUBB");
  });

  it("draws every line of the net the same width, inside a face and round its edge", async () => {
    await setup({ nextScramble: async () => "R" });
    await screen.findByText("R");
    const net = screen.getByTestId("cube-net");
    const widths = new Set<string>();
    for (const face of net.querySelectorAll("[data-face]")) {
      const edge = face.querySelector("[data-edge]")!;
      const [left, top, size] = ["x", "y", "width"].map((a) => Number(edge.getAttribute(a)));
      const stickers = Array.from(face.querySelectorAll("[data-color]"), (el) =>
        ["x", "y", "width"].map((a) => Number(el.getAttribute(a))),
      );
      const xs = [...new Set(stickers.map(([x]) => x))].sort((a, b) => a! - b!);
      const ys = [...new Set(stickers.map(([, y]) => y))].sort((a, b) => a! - b!);
      const side = stickers[0]![2]!;
      for (const [starts, from] of [
        [xs, left!],
        [ys, top!],
      ] as const) {
        widths.add((starts[0]! - from).toFixed(4));
        for (let i = 1; i < 3; i++) widths.add((starts[i]! - starts[i - 1]! - side).toFixed(4));
        widths.add((from + size! - starts[2]! - side).toFixed(4));
      }
    }
    expect(widths.size).toBe(1);
    expect(Number([...widths][0])).toBeGreaterThan(0);
  });
});

const frameCallbacks = new Map<HTMLVideoElement, VideoFrameRequestCallback>();

function watchVideoFrames() {
  beforeEach(() => {
    frameCallbacks.clear();
    let handle = 0;
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (this: HTMLVideoElement, callback) {
      frameCallbacks.set(this, callback);
      return ++handle;
    };
    HTMLVideoElement.prototype.cancelVideoFrameCallback = function (this: HTMLVideoElement) {
      frameCallbacks.delete(this);
    };
  });

  afterEach(() => {
    cleanup();
    Reflect.deleteProperty(HTMLVideoElement.prototype, "requestVideoFrameCallback");
    Reflect.deleteProperty(HTMLVideoElement.prototype, "cancelVideoFrameCallback");
  });
}

const panel = () => screen.getByLabelText("Camera", { selector: "section" });
const noPanel = () => expect(screen.queryByRole("region", { name: "Camera" })).not.toBeInTheDocument();
const status = () => within(panel()).getByRole("status");
const shownVideo = () => panel().querySelector("video")!;
const menuItems = () => {
  fireEvent.click(screen.getByRole("button", { name: "Menu" }));
  const items = within(screen.getByRole("navigation")).getAllByRole("button");
  fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
  return items.map((item) => item.textContent?.replace(/[^\x20-\x7e]/g, "").trim());
};
const fakeStream = () => {
  const stop = vi.fn<() => void>();
  return { stream: { getTracks: () => [{ stop }], getVideoTracks: () => [] } as unknown as MediaStream, stop };
};
const camera = (stream: MediaStream) => ({ openCamera: vi.fn<Platform["openCamera"]>(async () => stream) });
const refusingCamera = (name: string) => ({
  openCamera: vi.fn<Platform["openCamera"]>(async () => {
    throw new DOMException("no", name);
  }),
});
const frame = (metadata: Partial<VideoFrameCallbackMetadata>, now: number) => {
  const video = shownVideo();
  const callback = frameCallbacks.get(video);
  expect(callback).toBeDefined();
  act(() => callback!(now, { width: 1280, height: 720, mediaTime: 0, ...metadata } as VideoFrameCallbackMetadata));
};
describe("camera panel", () => {
  watchVideoFrames();

  it("keeps the scramble's picture through the solve, and shows the next one as soon as it is over", async () => {
    const kept: Record<string, string> = {
      reader: "reader bytes",
      detector: "detector bytes",
      habits: JSON.stringify({ uses: ["R"], camera: CAMERA }),
      algorithms: JSON.stringify({ sets: [] }),
    };
    const heard: { reader: (message: FromReader) => void; search: (message: FromSearch) => void } = {
      reader: () => {},
      search: () => {},
    };
    const posted: string[] = [];
    const analysis: AnalysisPlatform = {
      problem: null,
      files: { read: async (file) => (kept[file] ? new Blob([kept[file]]) : null), write: async () => {} },
      startReader: () => ({
        post: (message) => void posted.push(`reader ${message.type}`),
        listen: (listener) => void (heard.reader = listener),
        stop: () => {},
      }),
      startSearch: () => ({
        post: (message) => void posted.push(`search ${message.type}`),
        listen: (listener) => void (heard.search = listener),
        stop: () => {},
      }),
      startFollow: () => ({ post: () => {}, listen: () => {}, stop: () => {} }),

      siteFile: async () => null,
      setupFolder: async () => null,
      watchFrames: () => () => {},
    };
    const { key } = await setup(
      { ...camera(fakeStream().stream), analysis },
      { [SETTINGS_KEY]: JSON.stringify({ clearScreen: false }) },
    );
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(posted).toContain("reader start"));
    act(() => heard.reader({ type: "ready", adapter: "test" }));
    const net = () => screen.getByTestId("cube-net").innerHTML;
    const first = net();
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    expect(posted).toContain("search start");
    expect(net()).toBe(first);
    key("keyDown", 9_600);
    key("keyUp", 9_700);
    await waitFor(() => expect(net()).not.toBe(first));
    const second = net();
    act(() => heard.reader({ type: "finished" }));
    act(() =>
      heard.search({
        type: "analysed",
        result: { ok: false, reason: "The cube was not seen during the solve.", clip: null },
      }),
    );
    await act(async () => {});
    expect(net()).toBe(second);
    expect(document.querySelector(".cm-net .cm-cube3d")).toBeNull();
  });

  const KIT: Record<string, string> = {
    reader: "reader bytes",
    detector: "detector bytes",
    habits: JSON.stringify({ uses: ["R"], camera: CAMERA }),
    algorithms: JSON.stringify({ sets: [] }),
  };

  function fakeAnalysis(kept: Record<string, string> = KIT, site: Record<string, string> = {}) {
    const heard: {
      reader: (message: FromReader) => void;
      search: (message: FromSearch) => void;
      follow: (message: FromFollow) => void;
    } = {
      reader: () => {},
      search: () => {},
      follow: () => {},
    };
    const posted: string[] = [];
    const followed: ToFollow[] = [];
    const searched: ToSearch[] = [];
    const frames: { seen: (frame: VideoFrame, at: number, arrivedAt: number) => void } = { seen: () => {} };
    const analysis: AnalysisPlatform = {
      problem: null,
      files: {
        read: async (file) => (kept[file] ? new Blob([kept[file]]) : null),
        write: async () => {},
      },
      siteFile: async (file) => (site[file] ? { blob: new Blob([site[file]]), from: "folder" } : null),
      setupFolder: async () => ({ path: "C:/files", found: true }),
      startReader: () => ({
        post: (message) => void posted.push(`reader ${message.type}`),
        listen: (listener) => void (heard.reader = listener),
        stop: () => {},
      }),
      startSearch: () => ({
        post: (message) => {
          posted.push(`search ${message.type}`);
          searched.push(message);
        },
        listen: (listener) => void (heard.search = listener),
        stop: () => {},
      }),
      startFollow: () => ({
        post: (message) => void followed.push(message),
        listen: (listener) => void (heard.follow = listener),
        stop: () => {},
      }),
      watchFrames: (_, seen) => {
        frames.seen = seen;
        return () => {};
      },
    };
    return { analysis, heard, posted, searched, followed, frames };
  }

  it("reads a try in the trainer: the turned-over scramble, where to stop, and its turning against solves", async () => {
    const { analysis, heard, posted, searched, followed } = fakeAnalysis();
    const solveStore = memorySolveStore();
    await solveStore.add(
      { id: 1, ms: 12_000, penalty: "OK", scramble: "R U", date: 1_797_484_800 },
      {
        ...analysisFor({ id: 1, ms: 12_000, penalty: "OK" }, 0, null),
        outcome: "full",
        moves: [
          { move: "R", at: 700 },
          { move: "U", at: 2_200 },
        ],
        steps: [{ name: "oll", start: 0, first: 700, end: 2_200, case: "OLL 27", whole: null }],
      },
    );
    const { deps, solve } = await setup({
      ...camera(fakeStream().stream),
      analysis,
      solveStore,
      scrambleTo: async () => "R U F'",
    });
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(posted).toContain("reader start"));
    act(() => heard.reader({ type: "ready", adapter: "test" }));
    fromMenu("Practice");
    await waitFor(() => expect(screen.getByTestId("scramble")).toHaveTextContent("R U F'"));
    await waitFor(() => expect(followed.at(-1)).toEqual({ type: "start", scramble: "L D F'" }));
    act(() =>
      heard.follow({
        type: "scramble",
        scramble: "L D F'",
        state: { kind: "wrong", slip: { number: 1, expected: "L", did: "D'", fix: ["D", "L"], next: 1, made: ["D'"] } },
      }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Move 1 was U', not R. To fix: U R, then go on from move 2");
    act(() => heard.follow({ type: "scramble", scramble: "L D F'", state: { kind: "following", done: 3, total: 3 } }));

    solve(1_000, 2_600);
    expect(searched[0]).toMatchObject({
      type: "start",
      scramble: "L D F'",
      drill: { key: "OLL 27", step: "oll", colour: "U" },
    });
    const last = await screen.findByRole("region", { name: "Last try" });
    expect(last).toHaveTextContent("Reading your turns");
    act(() => heard.reader({ type: "finished" }));
    act(() => heard.search({ type: "ending", ending: "DNF" }));
    act(() =>
      heard.search({
        type: "analysed",
        result: {
          ok: true,
          found: {
            outcome: "full",
            colour: "U",
            hold: ["z2"],
            moves: [
              { move: "R", at: 900 },
              { move: "U'", at: 2_150 },
            ],
            steps: [{ name: "oll", start: 0, first: 900, end: 2_150, case: "OLL 27", whole: null }],
          },
        },
      }),
    );
    await waitFor(() => expect(last).toHaveTextContent("This tryR U'"));
    expect(last).toHaveTextContent("Turning1.25-0.25");
    expect(last).toHaveTextContent("In solves1.50 turning, average of 1");
    expect((await deps.solveStore.load()).map((s) => s.id)).toEqual([1]);
    expect((await deps.solveStore.analyses()).map((a) => a.id)).toEqual([1]);
    expect(deps.record).not.toHaveBeenCalled();
    expect(screen.queryByText(/DNF/)).not.toBeInTheDocument();
  });

  it("shows the first wrong turn of a failed try in red, and keeps the user's own way once done twice", async () => {
    const own = "L' U' L U' L' U2 L";
    const { analysis, heard, posted } = fakeAnalysis();
    const { solve, store } = await setup(
      { ...camera(fakeStream().stream), analysis },
      { "cubemetrics.training": JSON.stringify({ list: "OLL", picked: ["OLL 26"] }) },
    );
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(posted).toContain("reader start"));
    act(() => heard.reader({ type: "ready", adapter: "test" }));
    fromMenu("Practice");
    const readTry = async (at: number, text: string, done: boolean) => {
      await waitFor(() => expect(screen.getByTestId("scramble")).toHaveTextContent("R U F'"));
      act(() => heard.reader({ type: "ready", adapter: "test" }));
      solve(at, 2_600);
      const moves = text.split(" ").map((move, i) => ({ move, at: 500 + 100 * i }));
      const end = moves.at(-1)!.at;
      act(() => heard.reader({ type: "finished" }));
      act(() => heard.search({ type: "ending", ending: "DNF" }));
      const steps = done ? [{ name: "oll" as const, start: 0, first: 500, end, case: "OLL 26", whole: null }] : [];
      const found = { outcome: "full" as const, colour: "U" as const, hold: ["z2" as const], moves, steps };
      act(() => heard.search({ type: "analysed", result: { ok: true, found } }));
      await waitFor(() =>
        expect(screen.getByRole("region", { name: "Last try" })).not.toHaveTextContent("Reading your turns"),
      );
    };
    await readTry(1_000, "R U2 R' U R", false);
    const last = screen.getByRole("region", { name: "Last try" });
    expect(last).toHaveTextContent("The camera did not see it solved");
    expect(last.querySelector("mark")).toHaveTextContent(/^U$/);
    await readTry(10_000, own, true);
    expect(last).not.toHaveTextContent("Your moves");
    await readTry(20_000, own, true);
    expect(last).toHaveTextContent(`Your moves${own}`);
    expect(JSON.parse(store.get("cubemetrics.training")!)).toMatchObject({
      ways: { "OLL 26": [{ moves: own }, { moves: own }] },
    });
  });

  describe("scramble check", () => {
    const wrong = (scramble: string): FromFollow => ({
      type: "scramble",
      scramble,
      state: {
        kind: "wrong",
        slip: { number: 2, expected: "U", did: "U'", fix: ["U2"], next: 2, made: ["R", "U'"] },
      },
    });
    const frameOf = () => ({ close: vi.fn<() => void>() }) as unknown as VideoFrame;
    const alert = () => screen.queryByRole("alert");

    async function scrambling(settings: { clearScreen?: boolean } = {}) {
      const fake = fakeAnalysis();
      const app = await setup(
        { ...camera(fakeStream().stream), analysis: fake.analysis },
        { [SETTINGS_KEY]: JSON.stringify(settings) },
      );
      await within(panel()).findByText(/Measuring frame rate/);
      for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
      await waitFor(() => expect(fake.posted).toContain("reader start"));
      act(() => fake.heard.reader({ type: "ready", adapter: "test" }));
      return { ...fake, ...app };
    }

    it("reads the camera between solves and hands the readings to the scramble follower", async () => {
      const { posted, followed, frames, heard } = await scrambling();
      expect(followed).toContainEqual({ type: "start", scramble: "R U R' U'" });
      act(() => frames.seen(frameOf(), 100, 100));
      expect(posted.at(-1)).toBe("reader frame");
      const reading = {
        at: 100,
        present: new Float32Array(6),
        stickers: new Float32Array(378),
        pose: new Float32Array(9),
      };
      const size = { width: 1280, height: 720 };
      act(() => heard.reader({ type: "readings", readings: [reading], boxes: [null], size, lag: 0, gpuMs: 1 }));
      expect(followed.at(-1)).toEqual({ type: "readings", readings: [reading] });
    });

    it("says which move went wrong and how to fix it, marks it in the scramble, and stops once it is fixed", async () => {
      const { heard } = await scrambling();
      act(() => heard.follow(wrong("R U R' U'")));
      expect(alert()).toHaveTextContent(/^Move 2 was U', not U\. To fix: U2, then go on from move 3$/);
      expect(screen.getByTestId("scramble")).toHaveTextContent(/^R U R' U'$/);
      expect(screen.getByTestId("scramble").querySelector("mark")).toHaveTextContent(/^U$/);
      act(() =>
        heard.follow({ type: "scramble", scramble: "R U R' U'", state: { kind: "following", done: 2, total: 4 } }),
      );
      expect(alert()).toBeNull();
    });

    const SEEN = { hold: [], colour: null, steps: [], moves: [{ move: "U" as const, at: 500 }] };
    const say = (heard: { follow: (message: FromFollow) => void }, state: ScrambleState) =>
      act(() => heard.follow({ type: "scramble", scramble: "R U R' U'", state }));

    it("keeps the warning when Enter is pressed", async () => {
      const { heard, press } = await scrambling();
      act(() => heard.follow(wrong("R U R' U'")));
      press("Enter", 500, "Enter");
      expect(alert()).toHaveTextContent("Move 2");
    });

    it("saves and analyses a solve started on a wrong scramble from the moves really made", async () => {
      const { heard, searched, solve, deps } = await scrambling();
      act(() => heard.follow(wrong("R U R' U'")));
      solve(1_000, 9_000);
      expect(searched).toContainEqual(expect.objectContaining({ type: "start", scramble: "R U'" }));
      await screen.findByText("F2 D L'");
      expect(alert()).toBeNull();
      const [saved] = await deps.solveStore.load();
      expect(saved).toMatchObject({ scramble: "R U'" });
      expect(saved).not.toHaveProperty("wrongScramble");
    });

    it("hides the warning once the timer runs", async () => {
      const { heard, key } = await scrambling({ clearScreen: false });
      act(() => heard.follow(wrong("R U R' U'")));
      key("keyDown", 1_000);
      expect(alert()).not.toBeNull();
      key("keyUp", 2_000);
      expect(alert()).toBeNull();
    });

    it.each<[string, ScrambleState[], boolean]>([
      ["the camera lost track of a wrong scramble", [{ kind: "lost" }], true],
      ["only part of the scramble was seen", [{ kind: "following", done: 3, total: 4 }, { kind: "unsure" }], true],
      ["none of the scramble was seen", [{ kind: "following", done: 0, total: 4 }], false],
      ["the scramble was right", [{ kind: "following", done: 4, total: 4 }], false],
    ])("when %s, keeps the scramble it gave", async (_, states, marked) => {
      const { heard, solve, deps } = await scrambling();
      for (const state of states) say(heard, state);
      solve(1_000, 9_000);
      await screen.findByText("F2 D L'");
      const [saved] = await deps.solveStore.load();
      expect(saved!.scramble).toBe("R U R' U'");
      expect(saved!.wrongScramble).toBe(marked ? true : undefined);
      expect(within(listRows()[0]!).queryByTitle("Wrong scramble") !== null).toBe(marked);
    });

    async function analysedAs(state: ScrambleState, found: { start?: string }) {
      const { heard, solve, deps } = await scrambling();
      say(heard, state);
      solve(1_000, 9_000);
      await screen.findByText("F2 D L'");
      act(() => heard.reader({ type: "finished" }));
      act(() => heard.search({ type: "ending", ending: "solved" }));
      act(() =>
        heard.search({ type: "analysed", result: { ok: true, found: { outcome: "full", ...SEEN, ...found } } }),
      );
      const { id } = (await deps.solveStore.load())[0]!;
      await waitFor(async () => expect(await deps.solveStore.loadAnalysis(id)).not.toBeNull());
      await act(async () => {});
      return (await deps.solveStore.load())[0]!;
    }

    it("takes the wrong scramble mark back once the solve is seen to fit its scramble", async () => {
      expect(await analysedAs({ kind: "following", done: 3, total: 4 }, {})).not.toHaveProperty("wrongScramble");
    });

    it("marks a scramble the analysis finds was wrong, though the check never saw it", async () => {
      expect(await analysedAs({ kind: "following", done: 0, total: 4 }, { start: "R" })).toMatchObject({
        wrongScramble: true,
      });
    });

    it("saves an edited scramble with the solve", async () => {
      const { solve, deps } = await scrambling();
      solve(1_000, 9_000);
      await screen.findByText("F2 D L'");
      fireEvent.click(listRows()[0]!);
      const popup = showFields(await screen.findByRole("dialog", { name: "Solve No. 1" }));
      const box = within(popup).getByRole("textbox", { name: "Scramble" });
      fireEvent.change(box, { target: { value: "R U2" } });
      fireEvent.click(within(popup).getByRole("button", { name: "Save scramble" }));
      await waitFor(async () =>
        expect((await deps.solveStore.load())[0]).toMatchObject({ scramble: "R U2", firstScramble: "R U R' U'" }),
      );
    });

    it("says when the camera could not follow, only once a solve is being started", async () => {
      const { key } = await scrambling();
      expect(screen.queryByText(/not checked/)).toBeNull();
      key("keyDown", 1_000);
      expect(screen.getByText(/Scramble not checked/)).toBeVisible();
    });

    it("says nothing about a right scramble, even if the cube is then lost from view", async () => {
      const { heard, key } = await scrambling();
      const say = (state: Extract<FromFollow, { type: "scramble" }>["state"]) =>
        act(() => heard.follow({ type: "scramble", scramble: "R U R' U'", state }));
      say({ kind: "following", done: 4, total: 4 });
      say({ kind: "unsure" });
      key("keyDown", 1_000);
      expect(alert()).toBeNull();
      expect(screen.queryByText(/not checked/)).toBeNull();
    });

    it("warns when a solve is started partway through the scramble", async () => {
      const { heard, key } = await scrambling();
      act(() =>
        heard.follow({ type: "scramble", scramble: "R U R' U'", state: { kind: "following", done: 3, total: 4 } }),
      );
      expect(alert()).toBeNull();
      key("keyDown", 1_000);
      expect(alert()).toHaveTextContent("Saw 3 of 4 moves");
    });

    it("sends the reader nothing more once a camera check has asked it to finish, so the check can end", async () => {
      const { posted, followed, frames, heard } = await scrambling();
      act(() => frames.seen(frameOf(), 100, 100));
      fireEvent.click(screen.getByRole("button", { name: "Recalibrate" }));
      act(() => frames.seen(frameOf(), 200, 200));
      act(() => frames.seen(frameOf(), 2_300, 2_300));
      expect(posted.at(-1)).toBe("reader finish");
      act(() => frames.seen(frameOf(), 2_400, 2_400));
      expect(posted.at(-1)).toBe("reader finish");
      const reading = {
        at: 200,
        present: new Float32Array(6),
        stickers: new Float32Array(378),
        pose: new Float32Array(9),
      };
      const size = { width: 1280, height: 720 };
      act(() => heard.reader({ type: "readings", readings: [reading], boxes: [null], size, lag: 0, gpuMs: 1 }));
      expect(followed.at(-1)).toMatchObject({ type: "start" });
      act(() => heard.reader({ type: "finished" }));
      expect(screen.getByRole("list", { name: "Camera check" })).toBeInTheDocument();
      act(() => frames.seen(frameOf(), 2_500, 2_500));
      expect(posted.at(-1)).toBe("reader frame");
    });

    it("leaves the camera alone between solves when the setting is off", async () => {
      const { posted, frames } = await scrambling();
      setOption("Check my scramble with the camera", false);
      const unread = frameOf();
      act(() => frames.seen(unread, 100, 100));
      expect(posted).not.toContain("reader frame");
      expect(unread.close).toHaveBeenCalled();
    });
  });

  async function analysedSolve() {
    const { analysis, heard, posted } = fakeAnalysis();
    const ready = await setup({ ...camera(fakeStream().stream), analysis });
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(posted).toContain("reader start"));
    act(() => heard.reader({ type: "ready", adapter: "test" }));
    ready.key("keyDown", 1_000);
    ready.key("keyUp", 1_600);
    ready.key("keyDown", 9_600);
    ready.key("keyUp", 9_700);
    await act(async () => {});
    fireEvent.click(listRows().find((r) => within(r).getAllByRole("cell")[0]!.textContent === "1")!);
    const popup = showFields(await screen.findByRole("dialog", { name: "Solve No. 1" }));
    await act(async () => {});
    const seen = {
      at: 1_000,
      present: new Float32Array(6),
      stickers: new Float32Array(378),
      pose: new Float32Array(9),
    };
    act(() =>
      heard.reader({
        type: "readings",
        readings: [seen],
        boxes: [null],
        size: { width: 1280, height: 720 },
        lag: 0,
        gpuMs: 0,
      }),
    );
    act(() => heard.reader({ type: "finished" }));
    return { ...ready, heard, popup };
  }

  it("shows the last solve's steps under the time, open on the step that cost the most", async () => {
    const { analysis, heard, posted } = fakeAnalysis();
    const ready = await setup({ ...camera(fakeStream().stream), analysis });
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(posted).toContain("reader start"));
    act(() => heard.reader({ type: "ready", adapter: "test" }));
    ready.key("keyDown", 1_000);
    ready.key("keyUp", 1_600);
    ready.key("keyDown", 9_600);
    ready.key("keyUp", 9_700);
    await act(async () => {});
    act(() => heard.reader({ type: "finished" }));
    expect(screen.queryByRole("region", { name: "Last solve" })).toBeNull();
    const steps = [
      { name: "cross" as const, start: 0, first: 300, end: 1_000, case: null, whole: null },
      { name: "pair 1" as const, start: 1_000, first: 2_500, end: 3_000, case: null, whole: null },
    ];
    act(() =>
      heard.search({
        type: "analysed",
        result: {
          ok: true,
          found: {
            outcome: "full",
            colour: "D",
            hold: [],
            moves: [
              { move: "F", at: 300 },
              { move: "R", at: 1_000 },
              { move: "U", at: 2_500 },
              { move: "R", at: 3_000 },
            ],
            steps,
          },
        },
      }),
    );
    const strip = await screen.findByRole("region", { name: "Last solve" });
    expect(within(strip).getByRole("button", { name: /^Pair 1 / })).toHaveAttribute("aria-pressed", "true");
    ready.key("keyDown", 20_000);
    expect(screen.queryByRole("region", { name: "Last solve" })).toBeNull();
    ready.key("keyUp", 20_050);
    fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
    fireEvent.click(
      within(await screen.findByRole("region", { name: "Last solve" })).getByRole("button", {
        name: /^gain 1\.40\ss$/,
      }),
    );
    const opened = await screen.findByRole("dialog", { name: "Solve No. 1" });
    expect(within(opened).getByRole("tab", { name: "Analysis" })).toHaveAttribute("aria-selected", "true");
    expect(within(within(opened).getByRole("region", { name: "Picked step" })).getByRole("heading")).toHaveTextContent(
      "Pair 1",
    );
    expect(within(opened).getByRole("button", { name: "Play" })).toBeInTheDocument();
  });

  it("fills in a solve's open window once its analysis is saved", async () => {
    const { heard, popup } = await analysedSolve();
    expect(within(popup).queryByRole("region", { name: "Picked step" })).toBeNull();
    const step = { name: "cross" as const, start: 0, first: 500, end: 2_000, case: null, whole: null };
    act(() =>
      heard.search({
        type: "analysed",
        result: {
          ok: true,
          found: { outcome: "full", colour: "D", hold: [], moves: [{ move: "R", at: 900 }], steps: [step] },
        },
      }),
    );
    await openAnalysis(popup);
    expect(within(popup).getByRole("region", { name: "Picked step" })).toBeInTheDocument();
  });

  it.each([
    ["+2", "10.00+", "one turn from solved"],
    ["DNF", "DNF", "more than one turn from solved"],
  ] as const)("marks a solve %s when the cube was not solved at the stop, and says why", async (ending, time, why) => {
    const { deps, heard, popup } = await analysedSolve();
    act(() => heard.search({ type: "ending", ending }));
    expect(within(popup).getByRole("button", { name: ending })).toHaveAttribute("aria-pressed", "true");
    expect(within(popup).getByTestId("popup-time")).toHaveTextContent(time);
    expect(screen.getByRole("alert")).toHaveTextContent(why);
    expect((await deps.solveStore.load())[0]!.penalty).toBe(ending);
  });

  it("leaves the time alone and says so in one line when the camera could not tell how the solve ended", async () => {
    const { deps, heard, popup } = await analysedSolve();
    act(() => heard.search({ type: "ending", ending: "unsure" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't tell if this was solved");
    expect(within(popup).queryByRole("button", { pressed: true })).toBeNull();
    expect((await deps.solveStore.load())[0]!.penalty).toBe("OK");
  });

  it("leaves the time alone when the cube was solved or the penalty was already changed", async () => {
    const { heard, popup } = await analysedSolve();
    const pressed = (name: string) => within(popup).getByRole("button", { name, pressed: true });
    act(() => heard.search({ type: "ending", ending: "solved" }));
    expect(within(popup).queryByRole("button", { pressed: true })).toBeNull();
    fireEvent.click(within(popup).getByRole("button", { name: "+2" }));
    act(() => heard.search({ type: "ending", ending: "DNF" }));
    act(() => heard.search({ type: "ending", ending: "unsure" }));
    expect(pressed("+2")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("uses the models and habits that come with the site when none are kept, so solves are read at once", async () => {
    const { reader, detector, habits } = KIT;
    const { analysis, posted } = fakeAnalysis({}, { reader: reader!, detector: detector!, habits: habits! });
    await setup({ ...camera(fakeStream().stream), analysis });
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(posted).toContain("reader start"));
  });

  it("loads all four files by itself, and a file kept on this port wins over the folder's", async () => {
    const { analysis } = fakeAnalysis({ habits: KIT.habits! }, KIT);
    await setup({ analysis });
    fromMenu("Solve analysis");
    const dialog = screen.getByRole("dialog", { name: "Solve analysis" });
    const row = (label: string) => within(dialog).getByText(label).closest("tr");
    await waitFor(() => expect(row("J Perm list (jperm.json)")).toHaveTextContent("from the setup folder"));
    expect(row("Reader model (.onnx)")).toHaveTextContent("from the setup folder");
    expect(row("Detector model (.onnx)")).toHaveTextContent("from the setup folder");
    expect(row("Habits file (habits.json)")).toHaveTextContent(": kept");
    expect(dialog).toHaveTextContent("Setup folder: C:/files");
  });

  it("checks the camera from setup and learns where it looks from two seconds of the usual hold", async () => {
    const { analysis, heard, posted, frames } = fakeAnalysis();
    const { store } = await setup({ ...camera(fakeStream().stream), analysis });
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(posted).toContain("reader start"));
    act(() => heard.reader({ type: "ready", adapter: "test" }));
    fromMenu("Solve analysis");
    const dialog = screen.getByRole("dialog", { name: "Solve analysis" });
    expect(dialog).toHaveTextContent("Hold the cube white on top, green facing you");
    fireEvent.click(within(dialog).getByRole("button", { name: "Check camera" }));
    expect(dialog).toHaveTextContent("Looking for 2 seconds");
    const times = Array.from({ length: 121 }, (_, i) => (i * 1000) / 60);
    act(() => times.forEach((at) => frames.seen({ close: () => {} } as VideoFrame, at, at)));
    expect(posted.filter((m) => m === "reader frame")).toHaveLength(121);
    expect(posted.at(-1)).toBe("reader finish");
    const held = unpackClip(solve2at60).readings.filter((r) => r.at < 2000);
    const box = { cx: 640, cy: 400, size: 300 };
    act(() => {
      heard.reader({
        type: "readings",
        readings: held,
        boxes: times.map(() => box),
        size: { width: 1280, height: 720 },
        lag: 0,
        gpuMs: 1,
      });
      heard.reader({ type: "finished" });
    });
    expect(await within(dialog).findByText("The camera gives 60 frames a second.")).toBeInTheDocument();
    expect(dialog).toHaveTextContent("Camera position learned from this hold");
    const { positions } = JSON.parse(store.get("cubemetrics.cameras")!);
    expect(positions[""].matrix).toHaveLength(9);
    expect(positions[""].matrix).not.toEqual(CAMERA.matrix);
  });

  async function readyToCheck() {
    const fake = fakeAnalysis();
    const ready = await setup({ ...camera(fakeStream().stream), analysis: fake.analysis });
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    await waitFor(() => expect(fake.posted).toContain("reader start"));
    act(() => fake.heard.reader({ type: "ready", adapter: "test" }));
    return { ...fake, ...ready };
  }

  function checkCamera() {
    fromMenu("Solve analysis");
    const dialog = screen.getByRole("dialog", { name: "Solve analysis" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Check camera" }));
    return dialog;
  }

  it("recalibrates from the button beside the camera: one click opens the check and starts looking", async () => {
    const { posted } = await readyToCheck();
    fireEvent.click(within(panel()).getByRole("button", { name: "Recalibrate" }));
    const dialog = screen.getByRole("dialog", { name: "Solve analysis" });
    expect(dialog).toHaveTextContent("Looking for 2 seconds");
    expect(posted).toContain("reader start");
  });

  describe("the camera guide", () => {
    const SITE_ONLY = { reader: KIT.reader!, detector: KIT.detector!, habits: KIT.habits! };
    const invite = () => screen.queryByRole("button", { name: "New here? Set up the camera" });
    const guideWindow = () => screen.getByRole("dialog", { name: "Set up camera" });

    it("invites a new visitor, times the reader by itself, learns the camera, and is not offered again", async () => {
      const { analysis, heard, posted, frames } = fakeAnalysis({}, SITE_ONLY);
      const { store } = await setup({ ...camera(fakeStream().stream), analysis });
      await within(panel()).findByText(/Measuring frame rate/);
      fireEvent.click(invite()!);
      expect(guideWindow()).toHaveTextContent("Counting how many pictures a second");
      for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
      await waitFor(() => expect(posted).toContain("reader start"));
      act(() => heard.reader({ type: "ready", adapter: "test" }));
      expect(posted).toContain("reader time");
      act(() => heard.reader({ type: "timed", ms: 50, frames: 6 }));
      fireEvent.click(within(guideWindow()).getByRole("button", { name: "Check" }));
      const times = Array.from({ length: 121 }, (_, i) => (i * 1000) / 60);
      act(() => times.forEach((at) => frames.seen({ close: () => {} } as VideoFrame, at, at)));
      act(() => {
        heard.reader({
          type: "readings",
          readings: unpackClip(solve2at60).readings.filter((r) => r.at < 2000),
          boxes: times.map(() => ({ cx: 640, cy: 400, size: 300 })),
          size: { width: 1280, height: 720 },
          lag: 0,
          gpuMs: 1,
        });
        heard.reader({ type: "finished" });
      });
      expect(guideWindow()).toHaveTextContent("The camera is set up");
      expect(Object.keys(JSON.parse(store.get("cubemetrics.cameras")!).positions)).toHaveLength(1);
      fireEvent.click(within(guideWindow()).getByRole("button", { name: "OK" }));
      expect(invite()).toBeNull();
    });

    it("turns the camera on from the guide, and keeps it on for the next visit", async () => {
      const { analysis } = fakeAnalysis({}, SITE_ONLY);
      const { deps } = await setup(
        { ...camera(fakeStream().stream), analysis },
        { [SETTINGS_KEY]: JSON.stringify({ camera: false }) },
      );
      fromMenu("Set up camera");
      fireEvent.click(within(guideWindow()).getByRole("button", { name: "Turn camera on" }));
      await within(panel()).findByText(/Measuring frame rate/);
      expect(JSON.parse(deps.storage.getItem(SETTINGS_KEY)!).camera).toBe(true);
    });

    const plugged = (id: string, label: string) => {
      const track = { label, getSettings: () => ({ deviceId: id }), stop: () => {} };
      return {
        getTracks: () => [track],
        getVideoTracks: () => [{ ...track, addEventListener: () => {}, removeEventListener: () => {} }],
      } as unknown as MediaStream;
    };
    const DESK = { id: "desk", name: "Webcam C920" };
    const PHONE = { id: "phone", name: "Pixel 9" };
    const twoCameras = () => ({
      openCamera: vi.fn<Platform["openCamera"]>(async (id) =>
        id === "phone" ? plugged("phone", "Pixel 9") : plugged("desk", "Webcam C920 (046d:082d)"),
      ),
      cameras: { list: async () => [DESK, PHONE], watch: () => () => {} },
    });
    const measured = async (name: string) => {
      await within(panel()).findByText(name);
      await within(panel()).findByText(/Measuring frame rate/);
      for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
    };

    it("switches camera from the list, keeps the choice, and asks for the new camera's setup once", async () => {
      const { analysis } = fakeAnalysis();
      const { store, deps } = await setup({ ...twoCameras(), analysis });
      await measured("Webcam C920");
      const kept = () => JSON.parse(store.get("cubemetrics.cameras")!);
      await waitFor(() => expect(Object.keys(kept().positions)).toEqual(["desk"]));
      fromMenu("Set up camera");
      expect(guideWindow()).toHaveTextContent("The camera is set up");
      fireEvent.change(await within(guideWindow()).findByRole("combobox", { name: "Camera" }), {
        target: { value: "phone" },
      });
      await measured("Pixel 9");
      expect(deps.openCamera).toHaveBeenLastCalledWith("phone");
      expect(guideWindow()).toHaveTextContent("white on top and green facing you");
      expect(screen.queryByText(/is new here/)).toBeNull();
      fireEvent.click(within(guideWindow()).getByRole("button", { name: "OK" }));
      expect(await screen.findByText(/Pixel 9 is new here.*Set up camera/)).toBeInTheDocument();
      expect(kept()).toMatchObject({ chosen: PHONE });
      expect(Object.keys(kept().positions)).toEqual(["desk"]);
      cleanup();
      const again = await setup({ ...twoCameras(), analysis }, Object.fromEntries(store));
      expect(again.deps.openCamera).toHaveBeenLastCalledWith("phone");
    });

    it("switches to a phone that scans the code, and back to waiting for it on the next visit", async () => {
      const { analysis } = fakeAnalysis();
      let phoneIsHere = () => {};
      const find = vi.fn<NonNullable<Platform["phone"]>["find"]>(
        () => new Promise((resolve) => (phoneIsHere = resolve)),
      );
      const phone = { link: () => "https://site/phone.html#code", find };
      const { store, deps } = await setup({ ...twoCameras(), analysis, phone });
      await measured("Webcam C920");
      expect(find).not.toHaveBeenCalled();
      fromMenu("Set up camera");
      fireEvent.click(within(guideWindow()).getByRole("button", { name: "Use your phone" }));
      expect(find).toHaveBeenCalledTimes(1);
      await act(async () => phoneIsHere());
      expect(deps.openCamera).toHaveBeenLastCalledWith("phone");
      await measured("Pixel 9");
      expect(guideWindow()).toHaveTextContent("The phone is connected");
      cleanup();
      const missing = vi.fn<Platform["openCamera"]>(async (id) => {
        if (id === "phone") throw new DOMException("no", "NotFoundError");
        return plugged("desk", "Webcam C920");
      });
      await setup({ ...twoCameras(), openCamera: missing, analysis, phone }, Object.fromEntries(store));
      expect(await screen.findByText("Phone is not connected, so the default camera is on.")).toBeInTheDocument();
      expect(find).toHaveBeenCalledTimes(2);
      await act(async () => phoneIsHere());
      expect(missing.mock.calls.filter(([id]) => id === "phone")).toHaveLength(2);
      expect(await screen.findByText(/found, but its picture did not arrive/)).toBeInTheDocument();
      expect(find).toHaveBeenCalledTimes(2);
      fromMenu("Set up camera");
      fireEvent.click(within(guideWindow()).getByRole("button", { name: "Use your phone" }));
      expect(find).toHaveBeenCalledTimes(3);
    });

    it("lists the cameras as soon as one is allowed, so a slow one can be left for another", async () => {
      const { analysis } = fakeAnalysis();
      let allowed = false;
      const { openCamera, cameras } = twoCameras();
      await setup(
        {
          analysis,
          openCamera: vi.fn<Platform["openCamera"]>((id) => ((allowed = true), openCamera(id))),
          cameras: { ...cameras, list: async () => (allowed ? cameras.list() : []) },
        },
        { [SETTINGS_KEY]: JSON.stringify({ camera: false }) },
      );
      fromMenu("Set up camera");
      expect(within(guideWindow()).queryByRole("combobox", { name: "Camera" })).toBeNull();
      fireEvent.click(within(guideWindow()).getByRole("button", { name: "Turn camera on" }));
      await within(panel()).findByText(/Measuring frame rate/);
      for (let i = 0; i < 30; i++) frame({ captureTime: (i * 1000) / 15 }, 0);
      expect(guideWindow()).toHaveTextContent("too slow");
      expect(await within(guideWindow()).findByRole("combobox", { name: "Camera" })).toHaveDisplayValue("Webcam C920");
    });

    it("leaves the chosen camera out of a full backup", async () => {
      const { analysis } = fakeAnalysis();
      const chosen = JSON.stringify({ chosen: PHONE });
      const { deps } = await setup({ ...twoCameras(), analysis }, { "cubemetrics.cameras": chosen });
      fromMenu("Full backup");
      await waitFor(() => expect(deps.download).toHaveBeenCalled());
      const content = vi.mocked(deps.download).mock.calls[0]![1];
      const text = typeof content === "string" ? content : await content.text();
      expect(text).toContain("settings");
      expect(text).not.toContain("Pixel 9");
    });

    it("does not invite someone who has solves, or whose browser can't read a cube", async () => {
      const { analysis } = fakeAnalysis({}, SITE_ONLY);
      await setup({ analysis }, { [SOLVES_KEY]: savedSolves(12_000) });
      expect(invite()).toBeNull();
      cleanup();
      await setup({ analysis: { ...analysis, problem: "it has no WebGPU." } });
      expect(invite()).toBeNull();
      fromMenu("Set up camera");
      expect(guideWindow()).toHaveTextContent("it has no WebGPU.");
    });
  });

  describe("the hands-free timer", () => {
    const FRAME = 1000 / 60;
    const HANDS_FREE = { "cubemetrics.settings": JSON.stringify({ handsFree: true }) };

    function picture(resting: boolean, area: Zone, shift = 0): Patch {
      const values = new Uint8Array(area.width * area.height);
      for (let y = 0; y < area.height; y++)
        for (let x = 0; x < area.width; x++) {
          const hand = 60 * Math.sin((x + area.x) / 5 + y / 7) + 40 * Math.cos((y + area.y) / 4);
          const table = 60 * Math.sin((x + area.x + shift) / 3 - y / 4) + 30 * Math.cos((x * y) / 90);
          values[y * area.width + x] = 128 + (resting ? hand : table);
        }
      return { width: area.width, height: area.height, values };
    }
    const everywhere = { x: 0, y: 0, width: SMALL_WIDTH, height: SMALL_HEIGHT };
    const looks = (side: "left" | "right") => [cut(picture(true, everywhere), everywhere, FIRST_ZONES[side], 0)];
    const TAUGHT = {
      "cubemetrics.wrists": JSON.stringify(
        packPlaces({ zones: FIRST_ZONES, looks: { left: looks("left"), right: looks("right") } }),
      ),
    };

    async function atTheDesk(saved: Record<string, string>) {
      const fake = fakeAnalysis();
      const sent: ToReader[] = [];
      let resting = false;
      let moving = 0;
      const analysis: AnalysisPlatform = {
        ...fake.analysis,
        startReader: () => {
          const link = fake.analysis.startReader();
          return { ...link, post: (message, transfer) => (sent.push(message), link.post(message, transfer)) };
        },
        smallPicture: async (_, area) => picture(resting, area, resting ? 0 : moving++ * 9),
      };
      const app = await setup({ ...camera(fakeStream().stream), analysis }, saved);
      await within(panel()).findByText(/Measuring frame rate/);
      for (let i = 0; i < 60; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
      await waitFor(() => expect(sent.map((m) => m.type)).toContain("start"));
      act(() => fake.heard.reader({ type: "ready", adapter: "test" }));
      expect(await screen.findByText("R U R' U'")).toBeInTheDocument();
      let now = 0;
      const during = async (
        ms: number,
        hands: "rest" | "away",
        cube: "still" | "turning" | "last turns" | "solved",
      ) => {
        resting = hands === "rest";
        for (const until = now + ms; now < until; now += FRAME) {
          const at = now;
          app.at(at);
          const video = { close: () => {}, clone: () => ({ close: () => {} }) } as unknown as VideoFrame;
          await act(async () => fake.frames.seen(video, at, at));
          const y = cube === "still" || cube === "solved" ? 600 : 380 + 25 * (Math.round(at / FRAME) % 2);
          const turning = cube === "still" || cube === "solved" ? 0.1 : 0.95;
          const sights = [
            { at, cube: { x: 700, y }, turning, plain: cube === "solved" || cube === "last turns" ? 1 : 0.4 },
          ];
          act(() => fake.heard.reader({ type: "cube", sights }));
        }
      };
      return { ...app, ...fake, sent, during };
    }
    const cleared = () => getComputedStyle(screen.getByRole("complementary", { hidden: true })).visibility === "hidden";

    it("times a solve from the lift to the landing, and shows no clock before the start is sure", async () => {
      const { during } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      await during(400, "rest", "still");
      expect(cleared()).toBe(false);
      await during(400, "rest", "still");
      expect(cleared()).toBe(true);
      expect(screen.getAllByTestId("ready-bar")).toHaveLength(2);
      await during(300, "away", "still");
      expect(screen.queryByTestId("ready-bar")).toBeNull();
      expect(screen.getByTestId("time")).toHaveTextContent(/^0\.00$/);
      await during(5_000, "away", "turning");
      expect(listRows()).toHaveLength(0);
      expect(cleared()).toBe(true);
      await during(100, "rest", "solved");
      expect(cleared()).toBe(false);
      expect(listRows()).toHaveLength(0);
      expect(screen.getByTestId("scramble")).toHaveTextContent("F2 D");
      await during(500, "rest", "solved");
      expect(screen.getByTestId("scramble")).toHaveTextContent("F2 D");
      expect(within(listRows()[0]!).getByText(/^5\.[23]\d$/)).toBeInTheDocument();
      await during(1_500, "rest", "solved");
      expect(cleared()).toBe(false);
    });

    it("ends the solve when the cube is picked up again the moment the time shows", async () => {
      const { during } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      await during(800, "rest", "still");
      await during(300, "away", "still");
      await during(4_750, "away", "turning");
      await during(250, "away", "last turns");
      await during(70, "rest", "solved");
      expect(cleared()).toBe(false);
      expect(listRows()).toHaveLength(0);
      await during(1_500, "away", "turning");
      expect(within(listRows()[0]!).getByText(/^5\.[23]\d$/)).toBeInTheDocument();
      expect(cleared()).toBe(false);
      const time = screen.getByTestId("time").textContent;
      await during(1_000, "away", "turning");
      expect(screen.getByTestId("time")).toHaveTextContent(time!);
      expect(listRows()).toHaveLength(1);
    });

    it("undoes ready with Escape until the hands have left, and gives way to space at once", async () => {
      const { during, key } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      await during(800, "rest", "still");
      fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
      expect(cleared()).toBe(false);
      await during(1_000, "rest", "still");
      expect(cleared()).toBe(false);
      await during(200, "away", "still");
      await during(800, "rest", "still");
      expect(cleared()).toBe(true);
      key("keyDown", 10_000);
      key("keyUp", 10_600);
      key("keyDown", 15_600);
      expect(within(listRows()[0]!).getByText("5.00")).toBeInTheDocument();
    });

    it("keeps the inspection countdown through ready, a cube turned in the air and Escape, and a second Escape ends it", async () => {
      const inspect = JSON.stringify({ handsFree: true, useIns: "down", voice: "none" });
      const { during } = await atTheDesk({ "cubemetrics.settings": inspect, ...TAUGHT });
      const left = () => Number(screen.getByTestId("time").textContent);
      const escape = () => fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
      await during(800, "rest", "still");
      expect(left()).toBe(15);
      await during(3_000, "away", "turning");
      await during(1_000, "rest", "turning");
      expect(cleared()).toBe(false);
      await during(300, "away", "still");
      await during(1_000, "rest", "still");
      expect(cleared()).toBe(true);
      await waitFor(() => expect(left()).toBeLessThan(11));
      escape();
      expect(cleared()).toBe(false);
      await during(1_000, "rest", "still");
      expect(cleared()).toBe(false);
      await waitFor(() => expect(left()).toBeLessThan(10));
      await during(300, "away", "still");
      await during(1_000, "rest", "still");
      expect(cleared()).toBe(true);
      escape();
      escape();
      expect(screen.getByTestId("time")).toHaveTextContent(/^0\.00$/);
      expect(listRows()).toHaveLength(0);
    });

    it("stays out of the way while a window is open or a text box is in use, and drops ready when one opens", async () => {
      const { during } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      const dialog = openSettings();
      await during(900, "rest", "still");
      expect(cleared()).toBe(false);
      fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
      await during(200, "away", "still");
      await during(800, "rest", "still");
      expect(cleared()).toBe(true);
      fireEvent.click(screen.getByLabelText("Menu", { selector: "button" }));
      expect(cleared()).toBe(false);
      fireEvent.click(screen.getByLabelText("Menu", { selector: "button" }));
      await during(200, "away", "still");
      fireEvent.click(screen.getByRole("button", { name: "Search solves" }));
      act(() => screen.getByRole("searchbox").focus());
      await during(900, "rest", "still");
      expect(cleared()).toBe(false);
    });

    it("does nothing when it is off, and asks to be shown the wrists when it is turned on untaught", async () => {
      const { during, sent } = await atTheDesk(TAUGHT);
      await during(900, "rest", "still");
      expect(cleared()).toBe(false);
      expect(sent.some((m) => m.type === "frame" && m.onlySight)).toBe(false);
      cleanup();
      await atTheDesk({});
      setOption("Hands-free timer", true);
      expect(await screen.findByText(/show it where your wrists rest first/)).toBeInTheDocument();
    });

    const frameTimes = (sent: ToReader[]) => sent.flatMap((m) => (m.type === "frame" ? [m.at] : []));
    const readAt = (at: number) => ({
      at,
      present: new Float32Array(6),
      stickers: new Float32Array(378),
      pose: new Float32Array(9),
    });
    const read = (heard: { reader: (message: FromReader) => void }, ...times: number[]) => {
      const size = { width: 1280, height: 720 };
      const boxes = times.map(() => null);
      act(() => heard.reader({ type: "readings", readings: times.map(readAt), boxes, size, lag: 0, gpuMs: 1 }));
    };
    const followedTimes = (followed: ToFollow[]) =>
      followed.flatMap((m) => (m.type === "readings" ? m.readings.map((r) => r.at) : []));

    it("shares the reader with the scramble check: each frame goes once, and cube-only ones just when the check is not reading", async () => {
      const { during, sent, heard } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      await during(800, "rest", "still");
      expect(cleared()).toBe(true);
      fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
      expect(sent.at(-1)!.type).toBe("finish");
      await during(100, "away", "still");
      await during(300, "rest", "still");
      const checking = sent.filter((m) => m.type === "frame");
      expect(checking.length).toBeGreaterThan(50);
      expect(checking.some((m) => m.onlySight)).toBe(false);
      act(() => heard.follow({ type: "failed", scramble: "R U R' U'", reason: "test" }));
      await during(100, "rest", "still");
      expect(sent.at(-1)).toMatchObject({ type: "frame", onlySight: true });
      const times = frameTimes(sent);
      expect(new Set(times).size).toBe(times.length);
    });

    it("gives the scramble check the readings of a ready that came to nothing, in order", async () => {
      const { during, heard, followed } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      await during(300, "away", "still");
      read(heard, 100, 250);
      await during(1_000, "rest", "still");
      expect(cleared()).toBe(true);
      read(heard, 1_200, 1_250);
      expect(followedTimes(followed)).toEqual([100, 250]);
      fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
      expect(followedTimes(followed)).toEqual([100, 250, 1_200, 1_250]);
      read(heard, 1_280);
      await during(200, "rest", "still");
      read(heard, 1_290);
      act(() => heard.reader({ type: "finished" }));
      read(heard, 1_400, 1_420);
      expect(followedTimes(followed)).toEqual([100, 250, 1_200, 1_250, 1_280, 1_290, 1_400, 1_420]);
    });

    it("keeps a solve's own readings from the scramble check", async () => {
      const { during, heard, followed } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      await during(800, "rest", "still");
      read(heard, 780);
      await during(250, "away", "still");
      await during(2_000, "away", "turning");
      read(heard, 2_000);
      await during(700, "rest", "solved");
      expect(listRows()).toHaveLength(1);
      read(heard, 3_000);
      expect(followedTimes(followed)).not.toEqual(expect.arrayContaining([780]));
      expect(followedTimes(followed)).not.toEqual(expect.arrayContaining([2_000]));
      expect(followedTimes(followed)).not.toEqual(expect.arrayContaining([3_000]));
    });

    it("readies and starts on a wrong scramble as space does: the note goes, and the solve is saved from the moves made", async () => {
      const { during, heard, searched, deps } = await atTheDesk({
        [SETTINGS_KEY]: JSON.stringify({ handsFree: true, clearScreen: false }),
        ...TAUGHT,
      });
      const slip = { number: 2, expected: "U" as const, did: "U'" as const, fix: ["U2" as const], next: 2 };
      const wrong = { kind: "wrong" as const, slip: { ...slip, made: ["R" as const, "U'" as const] } };
      act(() => heard.follow({ type: "scramble", scramble: "R U R' U'", state: wrong }));
      await during(800, "rest", "still");
      expect(screen.getAllByTestId("ready-bar")).toHaveLength(2);
      expect(screen.getByRole("alert")).toHaveTextContent("Move 2");
      await during(250, "away", "still");
      await during(3_000, "away", "turning");
      expect(screen.queryByRole("alert")).toBeNull();
      await during(700, "rest", "solved");
      expect(searched).toContainEqual(expect.objectContaining({ type: "start", scramble: "R U'" }));
      const [saved] = await deps.solveStore.load();
      expect(saved).toMatchObject({ scramble: "R U'" });
      expect(saved).not.toHaveProperty("wrongScramble");
    });

    it("marks a solve started partway through the scramble, as space does", async () => {
      const { during, heard, deps } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      const partway = { kind: "following" as const, done: 3, total: 4 };
      act(() => heard.follow({ type: "scramble", scramble: "R U R' U'", state: partway }));
      await during(800, "rest", "still");
      await during(250, "away", "still");
      await during(3_000, "away", "turning");
      await during(700, "rest", "solved");
      expect((await deps.solveStore.load())[0]).toMatchObject({ scramble: "R U R' U'", wrongScramble: true });
    });

    it("with the scramble check off, reads the cube only while both wrists rest or a solve may be starting", async () => {
      const { during, sent } = await atTheDesk({
        [SETTINGS_KEY]: JSON.stringify({ handsFree: true, scrCheck: false }),
        ...TAUGHT,
      });
      await during(500, "away", "still");
      expect(sent.map((m) => m.type)).not.toContain("frame");
      await during(400, "rest", "still");
      expect(sent.filter((m) => m.type === "frame").every((m) => m.onlySight)).toBe(true);
      expect(sent.map((m) => m.type)).toContain("frame");
    });

    it("learns the wrists from three rests and keeps them, or says what went wrong", async () => {
      const { during, store } = await atTheDesk(HANDS_FREE);
      openHandsSetup();
      const dialog = screen.getByRole("dialog", { name: "Hands-free setup" });
      const learn = within(dialog).getByRole("button", { name: "Learn" });
      fireEvent.click(learn);
      expect(within(dialog).getByRole("status")).toHaveTextContent("1 of 3: rest both wrists");
      await during(17_000, "away", "still");
      expect(within(dialog).getByRole("status")).toHaveTextContent("It didn't work.");
      const learned = () => Object.keys(JSON.parse(store.get("cubemetrics.cameras")!).wrists);
      expect(learned()).toHaveLength(0);

      fireEvent.click(learn);
      for (let round = 1; round <= 3; round++) {
        await during(3_500, "rest", "still");
        expect(within(dialog).getByRole("status")).toHaveTextContent(`${round} of 3`);
        await during(2_000, "away", "still");
      }
      await during(100, "away", "still");
      expect(within(dialog).getByRole("status")).toHaveTextContent("It worked.");
      expect(learned()).toHaveLength(1);
      const now = () => within(dialog).getByRole("list", { name: "What it sees now" });
      expect(now()).toHaveTextContent("Left wrist: not resting");
      await during(500, "rest", "still");
      expect(now()).toHaveTextContent("Left wrist: resting");
      expect(now()).toHaveTextContent("Right wrist: resting");
      expect(now()).toHaveTextContent("Cube: lying still");
      expect(cleared()).toBe(false);
      await during(300, "rest", "turning");
      expect(now()).toHaveTextContent("Cube: not lying still");
      await during(300, "away", "still");
      expect(now()).toHaveTextContent("Left wrist: not resting");
      expect(now()).toHaveTextContent("Right wrist: not resting");
      fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
      await during(900, "rest", "still");
      expect(cleared()).toBe(true);
    }, 60_000);

    it("shows what it sees each time the setup window is opened, until a box is moved", async () => {
      const { during } = await atTheDesk({ ...HANDS_FREE, ...TAUGHT });
      openHandsSetup();
      await during(500, "rest", "still");
      const now = () => screen.queryByRole("list", { name: "What it sees now" });
      expect(now()).toHaveTextContent("Left wrist: resting");
      fireEvent.keyDown(screen.getByRole("button", { name: "left wrist box" }), { key: "ArrowRight" });
      expect(now()).toBeNull();
    });

    it("lets the wrist boxes be moved with the arrow keys", async () => {
      await atTheDesk(HANDS_FREE);
      openHandsSetup();
      const box = screen.getByRole("button", { name: "left wrist box" });
      const before = parseFloat(box.style.left);
      fireEvent.keyDown(box, { key: "ArrowRight" });
      expect(parseFloat(box.style.left)).toBeCloseTo(before + (100 * 2) / SMALL_WIDTH);
    });
  });

  it("offers no recalibrate button while the camera is still measuring its frame rate", async () => {
    await setup({ ...camera(fakeStream().stream), analysis: fakeAnalysis().analysis });
    await within(panel()).findByText(/Measuring frame rate/);
    expect(within(panel()).getByRole("button", { name: "Recalibrate" })).toBeDisabled();
  });

  it("checks the camera after a solve has been analysed", async () => {
    const { heard, popup } = await analysedSolve();
    act(() =>
      heard.search({
        type: "analysed",
        result: { ok: true, found: { outcome: "full", colour: "D", hold: [], moves: [], steps: [] } },
      }),
    );
    await waitFor(() => expect(within(popup).queryByRole("status", { name: "Not analysed" })).toBeNull());
    fireEvent.click(within(popup).getByRole("button", { name: "OK" }));
    expect(checkCamera()).toHaveTextContent("Looking for 2 seconds");
  });

  it("waits for a cancelled start's frames to be read before checking the camera", async () => {
    const { heard, posted, frames, key } = await readyToCheck();
    key("keyDown", 1_000);
    act(() => frames.seen({ close: () => {} } as VideoFrame, 1_000, 1_000));
    key("keyUp", 1_050);
    expect(posted.at(-1)).toBe("reader finish");
    const dialog = checkCamera();
    expect(dialog).toHaveTextContent("Wait for the last solve's analysis to finish.");
    expect(dialog).not.toHaveTextContent("Looking for 2 seconds");
    act(() => heard.reader({ type: "finished" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Check camera" }));
    expect(dialog).toHaveTextContent("Looking for 2 seconds");
  });

  it("ends a camera check whose camera sends nothing, and says so", async () => {
    const { heard, posted } = await readyToCheck();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const dialog = checkCamera();
      act(() => void vi.advanceTimersByTime(4_000));
      expect(posted.at(-1)).toBe("reader finish");
      act(() => heard.reader({ type: "finished" }));
      expect(dialog).toHaveTextContent("The camera gave no pictures.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops a camera check when the reader fails, and says a solve started during a check is not analysed", async () => {
    const { heard, key } = await readyToCheck();
    const dialog = checkCamera();
    fireEvent.click(within(dialog).getByRole("button", { name: "OK" }));
    key("keyDown", 1_000);
    expect(await screen.findByText(/camera check is still running, so this solve is not analysed/)).toBeInTheDocument();
    key("keyUp", 1_050);
    act(() => heard.reader({ type: "failed", reason: "The graphics card was lost." }));
    fromMenu("Solve analysis");
    expect(screen.getByRole("dialog", { name: "Solve analysis" })).not.toHaveTextContent("Looking for 2 seconds");
  });

  it("keeps a failed solve's readings and offers them from its window", async () => {
    const { heard, popup, deps } = await analysedSolve();
    const clip = { name: "readings", scramble: "R U", startHold: "", moves: "", endsSolved: true, at: [1], data: "AA" };
    act(() =>
      heard.search({ type: "analysed", result: { ok: false, reason: "The turns could not be worked out.", clip } }),
    );
    await openAnalysis(popup);
    const note = within(popup).getByRole("status", { name: "Not analysed" });
    expect(note).toHaveTextContent("The turns could not be worked out.");
    fireEvent.click(await within(note).findByRole("button", { name: "Download readings" }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    const [name, content] = vi.mocked(deps.download).mock.calls.at(-1)!;
    expect(name).toBe("cubemetrics_solve1_readings.json");
    expect(JSON.parse(await (content as Blob).text())).toEqual({ ...clip, name: "solve-1" });
  });

  const uploadVideo = (name: string) => {
    const input = screen.getByTestId("app").querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input).toHaveAttribute("accept", "video/*");
    const picked = vi.fn<() => void>();
    input.addEventListener("click", picked);
    fromMenu("Upload video");
    expect(picked).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { files: [new File(["frames"], name, { type: "video/mp4" })] } });
  };

  it("turns the webcam on once when the page loads, in the net's box, with the time still showing", async () => {
    const { deps } = await setup();
    expect(deps.openCamera).toHaveBeenCalledTimes(1);
    expect(status()).toHaveTextContent("Starting camera…");
    expect(panel()).toHaveTextContent("Webcam");
    expect(within(panel()).getByText("Webcam").compareDocumentPosition(status())).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(panel().closest(".cm-net")).not.toBeNull();
    expect(screen.getByTestId("time")).toBeVisible();
    expect(menuItems()).toEqual([
      "Practice",
      "Camera",
      "Camera is on Turn off",
      "Set up camera",
      "Solve analysis",
      "Upload video",
      "Your data",
      "Help",
      "Settings",
    ]);
  });

  it("stays off at load once it was turned off", async () => {
    const { deps } = await setup({}, { [SETTINGS_KEY]: JSON.stringify({ camera: false }) });
    expect(deps.openCamera).not.toHaveBeenCalled();
    noPanel();
    expect(menuItems()).toEqual([
      "Practice",
      "Camera",
      "Camera is off Turn on",
      "Set up camera",
      "Solve analysis",
      "Upload video",
      "Your data",
      "Help",
      "Settings",
    ]);
  });

  it("turns off from the menu, stopping the webcam, stays off after a reload, and turns back on", async () => {
    const { stream, stop } = fakeStream();
    const { store, unmount } = await setup(camera(stream));
    await within(panel()).findByText(/Measuring frame rate/);
    fromMenu("Camera is on Turn off");
    expect(stop).toHaveBeenCalledTimes(1);
    noPanel();
    unmount();
    const reloaded = await setup(camera(stream), Object.fromEntries(store));
    const { deps } = reloaded;
    expect(deps.openCamera).not.toHaveBeenCalled();
    noPanel();
    fromMenu("Camera is off Turn on");
    expect(deps.openCamera).toHaveBeenCalledTimes(1);
    expect(await within(panel()).findByText(/Measuring frame rate/)).toBeInTheDocument();
    expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject({ camera: false });
    expect(JSON.parse(reloaded.store.get(SETTINGS_KEY)!)).toMatchObject({ camera: true });
  });

  it("stops a webcam that opens only after it was turned off", async () => {
    const { stream, stop } = fakeStream();
    let grant!: (stream: MediaStream) => void;
    await setup({ openCamera: vi.fn<Platform["openCamera"]>(() => new Promise((resolve) => (grant = resolve))) });
    fromMenu("Camera is on Turn off");
    await act(async () => grant(stream));
    expect(stop).toHaveBeenCalledTimes(1);
    noPanel();
  });

  it("shows the webcam muted and inline, counts the measured frames, and accepts it at 60 fps", async () => {
    const { stream } = fakeStream();
    await setup(camera(stream));
    await within(panel()).findByText("Measuring frame rate · 0/30");
    const video = shownVideo();
    expect(video.srcObject).toBe(stream);
    expect(video.muted).toBe(true);
    expect(video).toHaveAttribute("playsinline");
    expect(video).toHaveAttribute("autoplay");
    for (let i = 0; i < 12; i++) frame({ captureTime: 5_000 + (i * 1000) / 60 }, 99_999);
    expect(status()).toHaveTextContent("Measuring frame rate · 12/30");
    for (let i = 12; i < 30; i++) frame({ captureTime: 5_000 + (i * 1000) / 60 }, 99_999);
    expect(status()).toHaveTextContent("60 fps · 1280×720");
    expect(panel()).toHaveTextContent("Webcam");
  });

  it("times the webcam by the callback's clock when the browser gives no capture time", async () => {
    const { stream } = fakeStream();
    await setup(camera(stream));
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 30; i++) frame({}, (i * 1000) / 30);
    expect(status()).toHaveTextContent("30 fps · 1280×720");
  });

  it("names the webcam's own setting when it sends fewer frames than it is set to", async () => {
    const stop = vi.fn<() => void>();
    const track = {
      stop,
      addEventListener: () => {},
      removeEventListener: () => {},
      getSettings: () => ({ frameRate: 30 }),
    };
    const stream = { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream;
    await setup(camera(stream));
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 30; i++) frame({ captureTime: (i * 1000) / 15.6 }, 0);
    expect(status()).toHaveTextContent("15.6 fps · too slow");
    expect(
      within(panel()).getByText(
        "Your webcam is set to 30 fps but sends only 15.6 fps. Reconstruction needs 30 or 60 fps. Turn off Low Light Compensation in the camera's settings, or add light.",
      ),
    ).toBeInTheDocument();
  });

  it("asks for more light when the webcam runs too slow", async () => {
    const { stream } = fakeStream();
    await setup(camera(stream));
    await within(panel()).findByText(/Measuring frame rate/);
    for (let i = 0; i < 30; i++) frame({ captureTime: (i * 1000) / 15.9 }, 0);
    expect(status()).toHaveTextContent("15.9 fps · too slow");
    expect(
      within(panel()).getByText(
        "Measured 15.9 fps; reconstruction needs 30 or 60 fps footage. Low light lowers a webcam's frame rate, so add light.",
      ),
    ).toBeInTheDocument();
  });

  it("says the camera was blocked, with no video", async () => {
    await setup(refusingCamera("NotAllowedError"));
    expect(await within(panel()).findByText("Camera blocked")).toBeInTheDocument();
    expect(
      within(panel()).getByText(
        "Camera access was denied. Allow the camera for this page, then turn it on from the ☰ menu.",
      ),
    ).toBeInTheDocument();
    expect(panel().querySelector("video")).toBeNull();
    expect(menuItems()[2]).toBe("Camera is on Turn off");
  });

  it("says there is no camera, pointing at Upload video", async () => {
    await setup(refusingCamera("NotFoundError"));
    expect(await within(panel()).findByText("No camera")).toBeInTheDocument();
    expect(
      within(panel()).getByText(
        "No camera could be opened. Check that one is connected and not in use by another program, or upload a video from the ☰ menu.",
      ),
    ).toBeInTheDocument();
  });

  it("plays an uploaded video in place of the webcam, stopping it, and Camera on returns to the webcam", async () => {
    const { stream, stop } = fakeStream();
    const release = vi.fn<() => void>();
    const { deps } = await setup({
      ...camera(stream),
      openVideoFile: vi.fn<Platform["openVideoFile"]>((file) => ({ url: `blob:${file.name}`, release })),
    });
    await within(panel()).findByText(/Measuring frame rate/);
    uploadVideo("solve.mp4");
    expect(stop).toHaveBeenCalledTimes(1);
    const video = shownVideo();
    expect(video).toHaveAttribute("src", "blob:solve.mp4");
    expect(video.loop).toBe(true);
    expect(video.controls).toBe(false);
    expect(panel()).toHaveTextContent("solve.mp4");
    expect(panel()).not.toHaveTextContent("Webcam");
    expect(menuItems()[2]).toBe("Camera is off Turn on");
    fromMenu("Camera is off Turn on");
    expect(release).toHaveBeenCalledTimes(1);
    expect(deps.openCamera).toHaveBeenCalledTimes(2);
    expect(await within(panel()).findByText("Webcam")).toBeInTheDocument();
  });

  it("uploads a video with the camera off, and rejects 24 fps footage by its media time", async () => {
    await setup({}, { [SETTINGS_KEY]: JSON.stringify({ camera: false }) });
    uploadVideo("film.mp4");
    for (let i = 0; i < 30; i++) frame({ mediaTime: i / 24 }, 1_000);
    expect(status()).toHaveTextContent("24.0 fps · too slow");
    expect(
      within(panel()).getByText("Measured 24.0 fps; reconstruction needs 30 or 60 fps footage."),
    ).toBeInTheDocument();
  });

  it("still times a solve with space after the camera was turned off and on from the menu", async () => {
    const user = userEvent.setup();
    const { deps, at } = await setup();
    await screen.findByText("R U R' U'");
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Camera is on Turn off" }));
    await user.click(screen.getByRole("button", { name: "Menu" }));
    await user.click(screen.getByRole("button", { name: "Camera is off Turn on" }));
    expect(panel()).toBeInTheDocument();
    at(1_000);
    await user.keyboard("[Space>]");
    at(1_600);
    await user.keyboard("[/Space]");
    at(13_945);
    await user.keyboard("[Space>]");
    at(14_000);
    await user.keyboard("[/Space]");
    expect(screen.getByTestId("time")).toHaveTextContent("12.34");
    expect(deps.openCamera).toHaveBeenCalledTimes(2);
  });
});

const acceptWebcam = async () => {
  await within(panel()).findByText(/Measuring frame rate/);
  for (let i = 0; i < 30; i++) frame({ captureTime: (i * 1000) / 60 }, 0);
  expect(status()).toHaveTextContent("60 fps");
};

describe("solve storage", () => {
  it("moves times saved by the old version into the new store, and keeps new times after a reload", async () => {
    const { deps, store, solve, unmount } = await setup({}, { [SOLVES_KEY]: savedSolves(12_000, 9_000) });
    expect(listRows()).toHaveLength(2);
    expect(store.has(SOLVES_KEY)).toBe(false);
    await screen.findByText("R U R' U'");
    solve(1_000, 8_000);
    unmount();
    await setup({ solveStore: deps.solveStore }, Object.fromEntries(store));
    expect(listRows()).toHaveLength(3);
    expect(screen.getByTestId("time")).toHaveTextContent("8.00");
  });

  it("keeps each solve's timing record, with when its inspection began", async () => {
    const finishedAt = new Date(2026, 11, 17, 12, 30).getTime();
    const { deps, key } = await setup(
      { today: () => new Date(finishedAt) },
      { [SETTINGS_KEY]: JSON.stringify({ useIns: "up" }) },
    );
    await screen.findByText("R U R' U'");
    key("keyDown", 0);
    key("keyUp", 100);
    key("keyDown", 3_000);
    key("keyUp", 3_600);
    key("keyDown", 13_600);
    key("keyUp", 13_700);
    expect(await deps.solveStore.loadAnalysis(1)).toEqual({
      id: 1,
      solveStart: finishedAt - 10_000,
      inspectionStart: finishedAt - 10_000 - 3_500,
      ms: 10_000,
      penalty: "OK",
      videoStart: null,
      outcome: "none",
      colour: null,
      hold: [],
      reason: null,
      read: null,
      moves: [],
      steps: [],
    });
  });

  it("warns once, on the first start the browser refuses persistent storage, and shows it in Settings", async () => {
    const { deps, store, unmount } = await setup({ solveStore: memorySolveStore({ grant: false }) });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "The browser has not granted persistent storage, so it may clear your times when disk space runs low. Make a full backup from the ☰ menu now and then.",
    );
    fireEvent.click(within(alert).getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    unmount();
    await setup({ solveStore: deps.solveStore }, Object.fromEntries(store));
    expect(await within(openSettings()).findByText("Persistent storage: not granted")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows granted persistent storage in Settings without a warning", async () => {
    await setup();
    expect(await within(openSettings()).findByText("Persistent storage: granted")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("keeps timing from local storage when the database can't be opened", async () => {
    const { solve } = await setup(
      { solveStore: memorySolveStore({ broken: true }) },
      { [SOLVES_KEY]: savedSolves(12_000) },
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(/can't be opened, so times are kept in local storage/);
    await screen.findByText("R U R' U'");
    solve(1_000, 8_000);
    expect(listRows()).toHaveLength(2);
  });
});

describe("saved video", () => {
  watchVideoFrames();

  const choice = () => within(panel()).queryByLabelText("Solve video");
  const openRow = async (n: number) => {
    fireEvent.click(listRows().find((r) => within(r).getAllByRole("cell")[0]!.textContent === String(n))!);
    return showFields(await screen.findByRole("dialog", { name: `Solve No. ${n}` }));
  };
  const closePopup = () => fireEvent.keyDown(window, { code: "Escape", key: "Escape" });
  const footageOf = (size: number) => ({ size, type: "video/webm" }) as Blob;
  const recorder = (video: Blob) => {
    const cancel = vi.fn<() => void>();
    return { cancel, record: vi.fn<Platform["record"]>(() => ({ stop: async () => video, cancel })) };
  };

  async function recordedSolve(overrides: Partial<Platform> = {}) {
    const { stream } = fakeStream();
    const app = await setup({ ...camera(stream), ...overrides });
    await screen.findByText("R U R' U'");
    await acceptWebcam();
    app.solve(1_000, 9_000);
    expect(app.deps.record).toHaveBeenCalledWith(stream);
    await waitFor(() => expect(choice()).not.toBeNull());
    return app;
  }

  it("records a solve from the webcam and keeps its video on Save", async () => {
    const { deps } = await recordedSolve();
    expect(choice()).toHaveTextContent(/^Keep this solve's video \(2\.4 MB\)\?\s*$/);
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(choice()).toBeNull());
    expect((await deps.solveStore.loadVideo("solve-1"))?.size).toBe(2_400_000);
    expect(await openRow(1)).toHaveTextContent("Video (2.4 MB)");
    closePopup();
    expect(within(openSettings()).getByText("Saved video: 2.4 MB of your 5 GB limit")).toBeInTheDocument();
  });

  it("stores no video until Save is pressed, keeping the time and its timing record", async () => {
    const { deps } = await recordedSolve();
    expect(
      within(choice()!)
        .getAllByRole("button")
        .map((b) => b.getAttribute("value")),
    ).toEqual(["Save"]);
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
    expect(await deps.solveStore.loadAnalysis(1)).not.toBeNull();
    expect(listRows()).toHaveLength(1);
    expect(within(await openRow(1)).getByRole("button", { name: "Attach video" })).toBeInTheDocument();
  });

  it("keeps an unchosen video through a false start, and discards it when the next solve starts", async () => {
    const { deps, key } = await recordedSolve();
    key("keyDown", 20_000);
    key("keyUp", 20_100);
    expect(choice()).not.toBeNull();
    key("keyDown", 21_000);
    expect(choice()).not.toBeNull();
    key("keyUp", 21_600);
    expect(choice()).toBeNull();
    key("keyDown", 30_000);
    await waitFor(() => expect(choice()).not.toBeNull());
    expect(deps.record).toHaveBeenCalledTimes(3);
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
  });

  it("keeps a solve deleted while its video is being saved deleted, with no video left behind", async () => {
    const { deps } = await recordedSolve();
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    fireEvent.click(within(await openRow(1)).getByRole("button", { name: "Delete" }));
    expect(listRows()).toHaveLength(0);
    await waitFor(() => expect(choice()).toBeNull());
    await act(async () => {});
    expect(await deps.solveStore.load()).toEqual([]);
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
  });

  it("asks before an attached file replaces an unsaved video, and turns the webcam back on after the check", async () => {
    const { deps } = await recordedSolve();
    vi.mocked(deps.confirm).mockReturnValueOnce(false);
    await attach(1, "pb.mp4");
    expect(deps.confirm).toHaveBeenLastCalledWith(
      "Checking the file pauses the webcam and discards the last solve's unsaved video. Attach it anyway?",
    );
    expect(choice()).not.toBeNull();
    expect(panel()).toHaveTextContent("Webcam");
    await attach(1, "pb.mp4");
    expect(panel()).toHaveTextContent("pb.mp4");
    for (let i = 0; i < 30; i++) frame({ mediaTime: i / 30 }, 0);
    expect(deps.openCamera).toHaveBeenCalledTimes(2);
    expect(await within(panel()).findByText("Webcam")).toBeInTheDocument();
    expect(choice()).toHaveTextContent("Keep pb.mp4 for solve No. 1 (6 B)?");
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(choice()).toBeNull());
    expect((await deps.solveStore.loadVideo("solve-1"))?.size).toBe(6);
  });

  it("says when an attached file can't be played", async () => {
    const { deps } = await savedTwo();
    await attach(1, "clip.mkv");
    act(() => void fireEvent.error(shownVideo()));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "clip.mkv was not saved to solve No. 1: it could not be played.",
    );
    expect(
      within(panel()).getByText("This browser can't play this video. Try an MP4 (H.264) or WebM file."),
    ).toBeInTheDocument();
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
  });

  const takes = () => {
    const made: { stop: Recording["stop"]; cancel: Recording["cancel"] }[] = [];
    const record = vi.fn<Platform["record"]>(() => {
      const size = (made.length + 1) * 1_000_000;
      const take = {
        stop: vi.fn<Recording["stop"]>(async () => footageOf(size)),
        cancel: vi.fn<Recording["cancel"]>(),
      };
      made.push(take);
      return take;
    });
    return { made, record };
  };
  const inTime = async (
    run: (app: Awaited<ReturnType<typeof setup>>, made: ReturnType<typeof takes>["made"]) => Promise<void>,
  ) => {
    const { made, record } = takes();
    const app = await setup({ ...camera(fakeStream().stream), record });
    await screen.findByText("R U R' U'");
    await acceptWebcam();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      await run(app, made);
    } finally {
      vi.useRealTimers();
    }
  };
  const later = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));

  it("records half a second past the stop, so the video shows how the solve ended, without holding up the time", () =>
    inTime(async ({ solve }, made) => {
      solve(1_000, 9_000);
      expect(listRows()).toHaveLength(1);
      expect(screen.getByTestId("time")).toHaveTextContent("9.00");
      await later(450);
      expect(made[0]!.stop).not.toHaveBeenCalled();
      expect(choice()).toBeNull();
      await later(100);
      expect(made[0]!.stop).toHaveBeenCalledTimes(1);
      expect(choice()).toHaveTextContent("Keep this solve's video (1.0 MB)?");
    }));

  it("records the next solve in full when it is started within that half second, and offers only its own video", () =>
    inTime(async ({ solve, deps }, made) => {
      solve(1_000, 9_000);
      await later(200);
      solve(10_300, 8_000);
      expect(made).toHaveLength(2);
      expect(made[0]!.cancel).toHaveBeenCalledTimes(1);
      expect(made[1]!.cancel).not.toHaveBeenCalled();
      await later(600);
      expect(made[0]!.stop).not.toHaveBeenCalled();
      expect(choice()).toHaveTextContent("Keep this solve's video (2.0 MB)?");
      fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
      await later(50);
      expect((await deps.solveStore.loadVideo("solve-2"))?.size).toBe(2_000_000);
      expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
    }));

  it("still offers the last solve's video when the next start, made within that half second, is a false one", () =>
    inTime(async ({ solve, key }, made) => {
      solve(1_000, 9_000);
      await later(200);
      key("keyDown", 10_300);
      await later(400);
      key("keyUp", 10_350);
      expect(made[0]!.cancel).not.toHaveBeenCalled();
      expect(made[1]!.cancel).toHaveBeenCalledTimes(1);
      expect(choice()).toHaveTextContent("Keep this solve's video (1.0 MB)?");
    }));

  it("drops the video of a solve deleted within that half second", () =>
    inTime(async ({ solve }, made) => {
      solve(1_000, 9_000);
      fireEvent.click(listRows()[0]!);
      await later(1);
      fireEvent.click(within(showFields(screen.getByRole("dialog"))).getByRole("button", { name: "Delete" }));
      await later(600);
      expect(made[0]!.cancel).toHaveBeenCalledTimes(1);
      expect(choice()).toBeNull();
    }));

  it("stops recording a start that was cancelled", async () => {
    const { stream } = fakeStream();
    const { cancel, record } = recorder(footageOf(10));
    const { key } = await setup({ ...camera(stream), record });
    await acceptWebcam();
    key("keyDown", 1_000);
    expect(record).toHaveBeenCalledTimes(1);
    act(() => void fireEvent.keyDown(window, { code: "Escape", key: "Escape" }));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(choice()).toBeNull();
  });

  it("refuses a video over the saved-video limit, keeping the time, until the limit is raised", async () => {
    const { deps } = await recordedSolve(recorder(footageOf(11_000_000_000)));
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Video not saved: it would take saved video to 11.0 GB, over your 5.0 GB limit. Delete saved videos, or raise the limit in Settings.",
    );
    expect(listRows()).toHaveLength(1);
    expect(choice()).not.toBeNull();
    setOption("Saved video limit (GB)", "20");
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(choice()).toBeNull());
    expect((await deps.solveStore.loadVideo("solve-1"))?.size).toBe(11_000_000_000);
  });

  it("says when the browser runs out of room, keeping the time", async () => {
    const { deps } = await recordedSolve({ solveStore: memorySolveStore({ videoRoom: 1_000 }) });
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Video not saved: the browser ran out of room for this site. Delete saved videos or free disk space.",
    );
    expect(await deps.solveStore.load()).toHaveLength(1);
  });

  it("does not record when video can't be stored, says so, and still times", async () => {
    const { stream } = fakeStream();
    const { deps, solve } = await setup({ ...camera(stream), solveStore: memorySolveStore({ video: false }) });
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Video can't be saved: this browser can't store video files. Solves aren't recorded; timing works as usual.",
    );
    await screen.findByText("R U R' U'");
    await acceptWebcam();
    solve(1_000, 9_000);
    expect(deps.record).not.toHaveBeenCalled();
    expect(listRows()).toHaveLength(1);
  });

  const attach = async (n: number, name: string) => {
    const popup = await openRow(n);
    const input = popup.querySelector<HTMLInputElement>('input[type="file"]')!;
    expect(input).toHaveAttribute("accept", "video/*");
    const picked = vi.fn<() => void>();
    input.addEventListener("click", picked);
    fireEvent.click(within(popup).getByRole("button", { name: "Attach video" }));
    expect(picked).toHaveBeenCalledTimes(1);
    fireEvent.change(input, { target: { files: [new File(["frames"], name, { type: "video/mp4" })] } });
  };
  const savedTwo = () =>
    setup({}, { [SOLVES_KEY]: savedSolves(12_000, 9_000), [SETTINGS_KEY]: JSON.stringify({ camera: false }) });

  it("offers to keep an attached file once it passes the frame-rate check, and saves it only on Save", async () => {
    const { deps } = await savedTwo();
    await attach(1, "pb.mp4");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(panel()).toHaveTextContent("pb.mp4");
    expect(choice()).toBeNull();
    for (let i = 0; i < 30; i++) frame({ mediaTime: i / 30 }, 0);
    expect(choice()).toHaveTextContent("Keep pb.mp4 for solve No. 1 (6 B)?");
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(choice()).toBeNull());
    expect((await deps.solveStore.loadVideo("solve-1"))?.size).toBe(6);
    expect(await openRow(1)).toHaveTextContent("Video (6 B)");
  });

  it("drops an attached file left unsaved when the next solve starts", async () => {
    const { deps, key } = await savedTwo();
    await screen.findByText("R U R' U'");
    await attach(1, "pb.mp4");
    for (let i = 0; i < 30; i++) frame({ mediaTime: i / 30 }, 0);
    expect(choice()).not.toBeNull();
    key("keyDown", 1_000);
    key("keyUp", 1_600);
    expect(choice()).toBeNull();
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
  });

  it("does not attach an uploaded video that fails the frame-rate check", async () => {
    const { deps } = await savedTwo();
    await attach(2, "slow.mp4");
    for (let i = 0; i < 30; i++) frame({ mediaTime: i / 24 }, 0);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "slow.mp4 was not saved to solve No. 2: it measured 24.0 fps, and saved video must be 30 or 60 fps.",
    );
    expect(await deps.solveStore.loadVideo("solve-2")).toBeNull();
  });

  it("downloads a saved video and deletes it on its own, keeping the solve", async () => {
    const { deps } = await recordedSolve();
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(choice()).toBeNull());
    fireEvent.click(await within(await openRow(1)).findByRole("button", { name: "Download" }));
    await waitFor(() => expect(deps.download).toHaveBeenCalled());
    const [name, content] = vi.mocked(deps.download).mock.calls[0]!;
    expect(name).toBe("cubemetrics_solve1_20261217_000000.webm");
    expect((content as Blob).size).toBe(2_400_000);
    expect((await deps.solveStore.loadVideo("solve-1"))?.size).toBe(2_400_000);
    fireEvent.click(within(await openRow(1)).getByRole("button", { name: "Delete video" }));
    expect(deps.confirm).toHaveBeenLastCalledWith("Delete this solve's saved video? It can't be recovered.");
    await waitFor(async () =>
      expect(within(await openRow(1)).getByRole("button", { name: "Attach video" })).toBeInTheDocument(),
    );
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
    expect(await deps.solveStore.load()).toHaveLength(1);
    expect(await deps.solveStore.loadAnalysis(1)).not.toBeNull();
  });

  it("deletes a solve with its video and timing record, leaving nothing behind", async () => {
    const { deps } = await recordedSolve();
    fireEvent.click(within(choice()!).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(choice()).toBeNull());
    fireEvent.click(within(await openRow(1)).getByRole("button", { name: "Delete" }));
    expect(deps.confirm).toHaveBeenLastCalledWith("Delete this solve and its saved video? This can't be undone.");
    expect(listRows()).toHaveLength(0);
    await waitFor(async () => expect(await deps.solveStore.load()).toEqual([]));
    expect(await deps.solveStore.loadVideo("solve-1")).toBeNull();
    expect(await deps.solveStore.loadAnalysis(1)).toBeNull();
  });
});
