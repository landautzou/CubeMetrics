import { afterEach, describe, expect, it, vi } from "vitest";
import { browserStorage } from "./storage";

describe("browserStorage", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("saves to localStorage when it works", () => {
    browserStorage().setItem("cubemetrics.test", "kept");
    expect(localStorage.getItem("cubemetrics.test")).toBe("kept");
  });

  it("keeps working in memory when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    const store = browserStorage();

    store.setItem("k", "v");
    expect(store.getItem("k")).toBe("v");
    store.removeItem("k");
    expect(store.getItem("k")).toBeNull();
  });
});
