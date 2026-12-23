import { useEffect, useLayoutEffect, useRef } from "react";
import type { TimerEvent, TimerState } from "../timer/timer";
import { downEvent, keyOwner } from "./keys";

interface GlobalKeys {
  open: { dialog: boolean; menu: boolean };
  closeOverlay: () => void;
  clearSearch: () => void;
  ignoreScramble: () => boolean;
  dispatch: (event: TimerEvent) => void;
  currentPhase: () => TimerState["phase"];
  now: () => number;
}

function typingInTextBox(): boolean {
  const el = document.activeElement;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly;
  return el instanceof HTMLInputElement && ["text", "search"].includes(el.type) && !el.readOnly;
}

export function useGlobalKeys(keys: GlobalKeys) {
  const latest = useRef(keys);
  useLayoutEffect(() => {
    latest.current = keys;
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = latest.current;
      const owner = keyOwner(k.open, typingInTextBox());
      if (owner === "overlay") {
        if (e.code === "Escape") k.closeOverlay();
        if (e.code === "Space" && !typingInTextBox()) e.preventDefault();
        return;
      }
      if (owner === "text") {
        if (e.code === "Escape") k.clearSearch();
        return;
      }
      if (e.code === "Space" || k.currentPhase() === "solving") e.preventDefault();
      if (e.repeat) return;
      if (e.key === "Enter" && k.currentPhase() !== "solving" && k.ignoreScramble()) return e.preventDefault();
      k.dispatch(downEvent(e.code, e.key, k.now()));
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code !== "Space" || typingInTextBox()) return;
      e.preventDefault();
      const k = latest.current;
      if (keyOwner(k.open, false) === "timer") k.dispatch({ type: "up", at: k.now() });
    };
    const onBlur = () => latest.current.dispatch({ type: "blur", at: latest.current.now() });
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);
}
