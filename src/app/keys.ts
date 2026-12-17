import type { TimerEvent } from "../timer/timer";

/** Which part of the page a key press belongs to. */
export type KeyOwner = "overlay" | "text" | "timer";

/**
 * Overlays (the menu and dialogs) come first: while one is open, keys never
 * reach the timer. Then a focused text box. Only then does the timer get keys.
 */
export function keyOwner(open: { dialog: boolean; menu: boolean }, typingInTextBox: boolean): KeyOwner {
  if (open.dialog || open.menu) return "overlay";
  if (typingInTextBox) return "text";
  return "timer";
}

/** The timer event for a key going down: space starts, Escape cancels, any other key stops a solve. */
export function downEvent(code: string, key: string, at: number): TimerEvent {
  if (code === "Space") return { type: "down", at };
  if (code === "Escape") return { type: "escape", at };
  return { type: "key", at, letter: /^[a-z]$/i.test(key) };
}

/** True while a text box or search field has focus, so keys type into it. */
export function typing(): boolean {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  return el instanceof HTMLInputElement && ["text", "search"].includes(el.type) && !el.readOnly;
}
