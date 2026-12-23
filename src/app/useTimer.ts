import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Penalty } from "../stats/stats";
import type { Settings } from "../settings/settings";
import { initialTimer, step, type TimerEvent, type TimerOptions, type TimerState } from "../timer/timer";
import type { Platform } from "../platform/browser";

export function useTimer(
  deps: Pick<Platform, "now" | "speak">,
  settings: Settings,
  onFinish: (ms: number, penalty: Penalty, inspectionMs: number | null, stoppedAt: number) => void,
) {
  const [timer, setTimer] = useState<TimerState>(initialTimer);
  const [, setFrame] = useState(0);
  const timerRef = useRef(timer);
  const settingsRef = useRef(settings);
  useLayoutEffect(() => {
    settingsRef.current = settings;
  });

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
        if (effect.type === "finish") onFinish(effect.ms, effect.penalty, effect.inspectionMs, event.at);
      }
    },
    [deps, onFinish],
  );

  const active = timer.phase !== "idle";
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => {
      dispatch({ type: "tick", at: deps.now() });
      setFrame((n) => n + 1);
    }, 30);
    return () => clearInterval(id);
  }, [active, dispatch, deps]);

  const currentPhase = useCallback(() => timerRef.current.phase, []);

  return { timer, currentPhase, dispatch };
}
