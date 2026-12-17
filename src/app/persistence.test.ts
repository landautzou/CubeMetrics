import { describe, expect, it } from "vitest";
import { save } from "./persistence";

describe("save", () => {
  it("does not throw when storage refuses the write", () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException("full", "QuotaExceededError");
      },
    };
    expect(() => save(refusing, "cubemetrics.solves", "[]")).not.toThrow();
  });
});
