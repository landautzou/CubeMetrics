import type { TimerEvent } from "../timer/timer";

export type KeyOwner = "overlay" | "text" | "timer";

export function keyOwner(open: { dialog: boolean; menu: boolean }, typingInTextBox: boolean): KeyOwner {
  if (open.dialog || open.menu) return "overlay";
  if (typingInTextBox) return "text";
  return "timer";
}

export function downEvent(code: string, key: string, at: number): TimerEvent {
  if (code === "Space") return { type: "down", at };
  if (code === "Escape") return { type: "escape", at };
  return { type: "key", at, letter: /^[a-z]$/i.test(key) };
}
