import { createBrowserPlatform } from "./browser";

vi.mock("cubing/twisty", () => ({
  TwistyPlayer: function TwistyPlayer(config: object) {
    const player = document.createElement("twisty-player");
    player.dataset.config = JSON.stringify(config);
    return player;
  },
}));

afterEach(() => {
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

describe("showCube", () => {
  const SUNE = "R U R' U R U2 R'";

  it("puts an animated cube in the host, set up at the case, and takes it out again", async () => {
    const host = document.createElement("div");
    const stop = createBrowserPlatform().showCube(host, { setup: "x2", alg: SUNE, anchor: "end", stickering: "OLL" });
    await vi.waitFor(() => expect(host.children).toHaveLength(1));
    expect(JSON.parse((host.firstElementChild as HTMLElement).dataset.config!)).toMatchObject({
      experimentalSetupAlg: "x2",
      alg: SUNE,
      experimentalSetupAnchor: "end",
      experimentalStickering: "OLL",
    });
    stop();
    expect(host.children).toHaveLength(0);
  });

  it("shows every sticker when no stickering is asked for, and nothing once stopped before it loads", async () => {
    const shown = document.createElement("div");
    createBrowserPlatform().showCube(shown, { setup: "F2 D", alg: "R U' R'", anchor: "start", stickering: null });
    const stopped = document.createElement("div");
    createBrowserPlatform().showCube(stopped, { setup: "", alg: SUNE, anchor: "start", stickering: null })();
    await vi.waitFor(() => expect(shown.children).toHaveLength(1));
    expect(JSON.parse((shown.firstElementChild as HTMLElement).dataset.config!)).toMatchObject({
      experimentalStickering: "full",
    });
    expect(stopped.children).toHaveLength(0);
  });
});
