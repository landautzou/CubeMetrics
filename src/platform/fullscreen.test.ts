import { afterEach, describe, expect, it, vi } from "vitest";
import { toggleFullscreen } from "./fullscreen";

describe("toggleFullscreen", () => {
  afterEach(() => {
    Reflect.deleteProperty(document.documentElement, "requestFullscreen");
    vi.restoreAllMocks();
  });

  it("stays as it is when the browser refuses to go fullscreen", async () => {
    const request = vi.fn<() => Promise<void>>(() => Promise.reject(new Error("not allowed in this frame")));
    document.documentElement.requestFullscreen = request;

    expect(() => toggleFullscreen()).not.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(request).toHaveBeenCalledTimes(1);
  });
});
