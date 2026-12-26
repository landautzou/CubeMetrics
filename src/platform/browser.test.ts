import { createBrowserPlatform } from "./browser";
import type { Shades } from "../cube/view";

type FakePlayer = HTMLElement & { experimentalSetupAlg?: string; alg?: string };
const players: FakePlayer[] = [];
const spun: string[] = [];
const black = (opacity: number) => ({
  color: { getHex: () => 0 },
  opacity,
  transparent: opacity < 1,
  needsUpdate: false,
});
const paint = (color: string): object => ({
  color: {
    setHex: (hex: number) => (color = hex.toString(16)),
    multiplyScalar: (by: number) => (color = `${color} at ${by}`),
  },
  clone: () => paint(color),
  shown: () => color,
});
const pieces = (count: number, stickers: number) =>
  Array.from({ length: count }, (_, i) =>
    Array.from({ length: stickers }, () => ({ facelet: { material: paint(`piece ${i}`) } })),
  );
const faceletInfo = { EDGES: pieces(12, 2), CORNERS: pieces(8, 3) };
const parts = { body: black(0.3), sticker: { color: { getHex: () => 0xff0000 }, opacity: 0.5, transparent: true } };

vi.mock("cubing/twisty", () => ({
  TwistyPlayer: function TwistyPlayer(props: object) {
    const player = Object.assign(document.createElement("twisty-player"), props, {
      async experimentalCurrentVantages() {
        return [{ scheduleRender: () => void spun.push("draw") }];
      },
      async experimentalCurrentThreeJSPuzzleObject() {
        return {
          kpuzzleFaceletInfo: faceletInfo,
          quaternion: { set: (...to: number[]) => void spun.push(`set ${to.join(",")}`) },
          rotateOnWorldAxis: ({ x, y, z }: { x: number; y: number; z: number }, angle: number) =>
            void spun.push(`${angle.toFixed(2)} about ${[x, y, z].map((n) => n.toFixed(2)).join(",")}`),
          traverse: (visit: (object: { material?: object }) => void) => {
            visit({});
            visit({ material: parts.body });
            visit({ material: parts.sticker });
          },
        };
      },
    });
    players.push(player);
    return player;
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("download", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => "blob:saved-file");
    URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("attaches the link to the page while it is clicked, then removes it", () => {
    let attachedWhileClicking = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      attachedWhileClicking = this.isConnected;
    });

    createBrowserPlatform().download("cstimer_20260101_000000.txt", "text");

    expect(click).toHaveBeenCalledTimes(1);
    expect(attachedWhileClicking).toBe(true);
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("names the file and keeps its URL alive until the download has had time to start", () => {
    let named: { href: string; download: string | null } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      named = { href: this.href, download: this.getAttribute("download") };
    });

    createBrowserPlatform().download("cstimer_20260101_000000.txt", "text");

    expect(named).toEqual({ href: "blob:saved-file", download: "cstimer_20260101_000000.txt" });
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:saved-file");
  });
});

describe("fullscreen", () => {
  afterEach(() => {
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
  });

  it("stays as it is when the browser refuses to go fullscreen", async () => {
    const request = vi.fn<() => Promise<void>>(() => Promise.reject(new Error("not allowed in this frame")));
    document.documentElement.requestFullscreen = request;

    expect(() => createBrowserPlatform().toggleFullscreen()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("speech", () => {
  type Voice = { lang: string; name: string };

  class FakeUtterance {
    voice: Voice | null = null;
    volume = 1;
    constructor(public text: string) {}
  }

  it("uses the voices that arrive after the platform was created, when the browser reports them", () => {
    let voices: Voice[] = [];
    let onVoicesChanged: () => void = () => {};
    const synth = {
      getVoices: () => voices,
      addEventListener: (_: string, handler: () => void) => (onVoicesChanged = handler),
      cancel: vi.fn<() => void>(),
      speak: vi.fn<(u: FakeUtterance) => void>(),
    };
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

    const { speak } = createBrowserPlatform();
    voices = [
      { lang: "en-GB", name: "Hazel" },
      { lang: "fr-FR", name: "Amelie" },
    ];
    onVoicesChanged();
    speak("20 seconds", "female", 50);

    const utterance = synth.speak.mock.calls[0]![0];
    expect(utterance.voice?.name).toBe("Hazel");
    expect(utterance.volume).toBe(0.5);
  });

  it("stays silent in a browser without speech", () => {
    expect(() => createBrowserPlatform().speak("8 seconds", "male", 100)).not.toThrow();
  });
});

describe("storage", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("saves to localStorage when it works", () => {
    createBrowserPlatform().storage.setItem("cubemetrics.test", "kept");
    expect(localStorage.getItem("cubemetrics.test")).toBe("kept");
  });

  it("keeps working in memory when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const { storage } = createBrowserPlatform();

    storage.setItem("k", "v");
    expect(storage.getItem("k")).toBe("v");
    storage.removeItem("k");
    expect(storage.getItem("k")).toBeNull();
  });
});

describe("camera", () => {
  it("asks for video only, at 1280×720 and 60 fps if the camera can", async () => {
    const stream = {} as MediaStream;
    const getUserMedia = vi.fn<MediaDevices["getUserMedia"]>(async () => stream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });

    await expect(createBrowserPlatform().openCamera()).resolves.toBe(stream);
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: false,
      video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
  });

  it("asks for exactly the camera it is given, with the same picture", async () => {
    const getUserMedia = vi.fn<MediaDevices["getUserMedia"]>(async () => ({}) as MediaStream);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
    await createBrowserPlatform().openCamera("p");
    expect(getUserMedia.mock.calls[0]![0]!.video).toMatchObject({ deviceId: { exact: "p" }, width: { ideal: 1280 } });
  });

  it("lists the cameras, and tells when one joins until it is told to stop", async () => {
    const devices = [{ kind: "videoinput", deviceId: "p", label: "Pixel 9" }];
    const mediaDevices = Object.assign(new EventTarget(), { enumerateDevices: async () => devices });
    vi.stubGlobal("navigator", { mediaDevices });
    const cameras = createBrowserPlatform().cameras!;
    expect(await cameras.list()).toEqual([{ id: "p", name: "Pixel 9" }]);
    const changed = vi.fn<() => void>();
    const stop = cameras.watch(changed);
    mediaDevices.dispatchEvent(new Event("devicechange"));
    stop();
    mediaDevices.dispatchEvent(new Event("devicechange"));
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("lists no cameras where the page has no camera API", async () => {
    vi.stubGlobal("navigator", {});
    expect(await createBrowserPlatform().cameras!.list()).toEqual([]);
  });

  it("passes on the browser's refusal", async () => {
    const denied = new DOMException("Permission denied", "NotAllowedError");
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => Promise.reject(denied) } });

    await expect(createBrowserPlatform().openCamera()).rejects.toBe(denied);
  });

  it("refuses instead of throwing where the page has no camera API, as over plain http", async () => {
    vi.stubGlobal("navigator", {});

    await expect(createBrowserPlatform().openCamera()).rejects.toBeInstanceOf(TypeError);
  });
});

describe("video file", () => {
  it("plays the file from an object URL that is revoked when released", () => {
    URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => "blob:solve-video");
    URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
    const file = new File(["frames"], "solve.mp4", { type: "video/mp4" });

    const opened = createBrowserPlatform().openVideoFile(file);

    expect(URL.createObjectURL).toHaveBeenCalledWith(file);
    expect(opened.url).toBe("blob:solve-video");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    opened.release();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:solve-video");
  });
});

describe("record", () => {
  it("records in VP8, which starts without stalling the camera the way VP9 does, when the browser has it", () => {
    const made: { mimeType?: string }[] = [];
    vi.stubGlobal(
      "MediaRecorder",
      Object.assign(
        function MediaRecorder(_: MediaStream, options: { mimeType?: string }) {
          made.push(options);
          return { start: () => {}, mimeType: options.mimeType, state: "recording" };
        },
        { isTypeSupported: (type: string) => type.startsWith("video/webm") },
      ),
    );
    createBrowserPlatform().record({} as MediaStream);
    expect(made).toEqual([{ mimeType: "video/webm;codecs=vp8" }]);
  });
});

describe("showReplay", () => {
  beforeEach(() => {
    players.length = 0;
    spun.length = 0;
  });

  async function replay(shades: Shades = new Map()) {
    const host = Object.assign(document.createElement("div"), { setPointerCapture: () => {} });
    const view = createBrowserPlatform().showReplay(host);
    view.load("F2 D", ["R", "U", "U"]);
    view.shade(shades);
    view.at(1.5);
    await vi.waitFor(() => expect(spun).toEqual(["draw"]));
    const drag = (type: string, clientX = 0, clientY = 0) =>
      host.dispatchEvent(new MouseEvent(type, { clientX, clientY }));
    return { host, view, drag, player: players[0]! };
  }

  it("shows the solve part way through a turn, also when asked before the 3D cube loaded", async () => {
    const { view, player } = await replay();
    expect(player).toMatchObject({ experimentalSetupAlg: "F2 D", alg: "R U U", timestamp: 1500 });
    view.at(0.25);
    expect(player).toMatchObject({ timestamp: 250 });
    view.load("L", ["D"]);
    expect(player).toMatchObject({ experimentalSetupAlg: "L", alg: "D" });
  });

  it("looks from the front, a little above and to the left, and tips the cube instead of the camera, over the top as well", async () => {
    const { player, drag } = await replay();
    expect(player).toMatchObject({ cameraLongitude: -19, cameraLatitude: 33, experimentalDragInput: "none" });
    drag("pointermove", 500, 500);
    expect(spun).toEqual(["draw"]);
    spun.length = 0;
    drag("pointerdown", 100, 100);
    for (const y of [300, 500, 700]) drag("pointermove", 100, y);
    drag("pointerup", 100, 700);
    drag("pointermove", 100, 900);
    const tips = spun.filter((call) => call.endsWith("about 0.95,0.00,0.33"));
    expect(tips.map((call) => call.split(" ")[0])).toEqual(["2.00", "4.00", "6.00"]);
    expect(spun.filter((call) => call === "draw")).toHaveLength(3);
  });

  it("keeps the cube upright however it is dragged, and still follows the pointer once it is upside down", async () => {
    const { view, drag } = await replay();
    drag("pointerdown", 100, 100);
    drag("pointermove", 200, 150);
    drag("pointermove", 300, 100);
    expect(spun.slice(-4)).toEqual(["set 0,0,0,1", "2.00 about 0.00,1.00,0.00", "0.00 about 0.95,0.00,0.33", "draw"]);
    drag("pointermove", 300, 300);
    drag("pointermove", 400, 300);
    expect(spun.slice(-3)[0]).toBe("1.00 about 0.00,1.00,0.00");
    view.turnBack();
    drag("pointermove", 500, 300);
    expect(spun.slice(-3)[0]).toBe("1.00 about 0.00,1.00,0.00");
  });

  it("shows the next pieces at half brightness and the ones for later as dark, also when asked before the cube loaded", async () => {
    const shown = (orbit: "EDGES" | "CORNERS", piece: number) =>
      new Set(faceletInfo[orbit][piece]!.map(({ facelet }) => (facelet.material as { shown: () => string }).shown()));
    const { view } = await replay(
      new Map([
        ["RF", "next"],
        ["RFD", "next"],
        ["UL", "hidden"],
      ]),
    );
    expect([shown("EDGES", 8), shown("CORNERS", 4), shown("EDGES", 3), shown("EDGES", 0)]).toEqual([
      new Set(["piece 8 at 0.5"]),
      new Set(["piece 4 at 0.5"]),
      new Set(["474e5a"]),
      new Set(["piece 0"]),
    ]);
    spun.length = 0;
    view.shade(new Map());
    expect([shown("EDGES", 8), shown("EDGES", 3)]).toEqual([new Set(["piece 8"]), new Set(["piece 3"])]);
    expect(spun).toEqual(["draw"]);
  });

  it("turns the cube back to the starting view, and takes it out when stopped", async () => {
    const { host, view } = await replay();
    view.turnBack();
    expect(spun.slice(-4)).toEqual(["set 0,0,0,1", "0.00 about 0.00,1.00,0.00", "0.00 about 0.95,0.00,0.33", "draw"]);
    view.stop();
    expect(host.children).toHaveLength(0);
  });
});
