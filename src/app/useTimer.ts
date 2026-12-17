import { useCallback, useEffect, useRef, useState } from "react";
import type { Penalty } from "../stats/stats";
import type { Settings } from "../settings/settings";
import { initialTimer, step, type TimerEvent, type TimerOptions, type TimerState } from "../timer/timer";
import type { AppDeps } from "./App";

/**
 * The timer state machine, fed by events. `onFinish` runs when a solve
 * stops. `timerRef` is the latest state, for listeners that must not
 * re-subscribe on every change.
 */
export function useTimer(
  deps: Pick<AppDeps, "now" | "speak">,
  settings: Settings,
  onFinish: (ms: number, penalty: Penalty) => void,
) {
  const [timer, setTimer] = useState<TimerState>(initialTimer);
  const [, setFrame] = useState(0);
  const timerRef = useRef(timer);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const dispatch = useCallback(
    (event: TimerEvent) => {
      const s = settingsRef.current;
      const options: TimerOptions = {
        inspection: s.useIns === "n" ? "off" : s.useIns,
        holdMs: Number(s.holdTime) * 1000,
        stopKey: s.stopKey,
      };
      const out = step(timerRef.current, event, options);
      timerRef.current = out.state;
      setTimer(out.state);
      for (const effect of out.effects) {
        if (effect.type === "voice" && s.voice !== "none") deps.speak(`${effect.seconds} seconds`, s.voice, s.volume);
        if (effect.type === "finish") onFinish(effect.ms, effect.penalty);
      }
    },
    [deps, onFinish],
  );

  // While the timer is doing anything, tick so the clock redraws and the voice alerts fire.
  const active = timer.phase !== "idle";
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      dispatch({ type: "tick", at: deps.now() });
      setFrame((n) => n + 1);
    }, 30);
    return () => clearInterval(id);
  }, [active, dispatch, deps]);

  return { timer, timerRef, dispatch };
}
