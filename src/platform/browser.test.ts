import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBrowserPlatform } from "./browser";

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
