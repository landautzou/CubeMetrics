import { describe, expect, it } from "vitest";
import { downEvent, keyOwner } from "./keys";

describe("keyOwner", () => {
  it("gives keys to an open overlay before anything else", () => {
    expect(keyOwner({ dialog: true, menu: false }, true)).toBe("overlay");
    expect(keyOwner({ dialog: false, menu: true }, false)).toBe("overlay");
  });

  it("gives keys to a focused text box when no overlay is open", () => {
    expect(keyOwner({ dialog: false, menu: false }, true)).toBe("text");
  });

  it("gives keys to the timer otherwise", () => {
    expect(keyOwner({ dialog: false, menu: false }, false)).toBe("timer");
  });
});

describe("downEvent", () => {
  it("maps space to down, Escape to escape", () => {
    expect(downEvent("Space", " ", 5)).toEqual({ type: "down", at: 5 });
    expect(downEvent("Escape", "Escape", 5)).toEqual({ type: "escape", at: 5 });
  });

  it("maps any other key to key, flagging letters", () => {
    expect(downEvent("KeyA", "a", 1)).toEqual({ type: "key", at: 1, letter: true });
    expect(downEvent("Digit1", "1", 1)).toEqual({ type: "key", at: 1, letter: false });
  });
});
