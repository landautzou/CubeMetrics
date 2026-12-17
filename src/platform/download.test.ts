import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { download } from "./download";

describe("download", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    URL.createObjectURL = vi.fn<typeof URL.createObjectURL>(() => "blob:saved-file");
    URL.revokeObjectURL = vi.fn<typeof URL.revokeObjectURL>();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("attaches the link to the page while it is clicked, then removes it", () => {
    let attachedWhileClicking = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      attachedWhileClicking = this.isConnected;
    });

    download("cstimer_20260101_000000.txt", "text");

    expect(click).toHaveBeenCalledTimes(1);
    expect(attachedWhileClicking).toBe(true);
    expect(document.querySelector("a[download]")).toBeNull();
  });

  it("names the file and keeps its URL alive until the download has had time to start", () => {
    let named: { href: string; download: string | null } | null = null;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      named = { href: this.href, download: this.getAttribute("download") };
    });

    download("cstimer_20260101_000000.txt", "text");

    expect(named).toEqual({ href: "blob:saved-file", download: "cstimer_20260101_000000.txt" });
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:saved-file");
  });
});
