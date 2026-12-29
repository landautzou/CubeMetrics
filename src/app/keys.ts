import type { TimerEvent } from "../timer/timer";

type KeyOwner = "overlay" | "text" | "timer";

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

export const isUndo = (e: Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "shiftKey" | "altKey" | "key">): boolean =>
  (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "z";
