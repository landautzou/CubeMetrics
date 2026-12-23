import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { FromFollow, ToFollow } from "../analysis/followProtocol";
import type { AnalysisPlatform } from "../platform/browser";
import type { WorkerLink } from "../platform/analysis";
import type { ScrambleState } from "../tracking/follow";
import type { Reading } from "../tracking/readings";
import type { ScrambleNoteState } from "../viz/ScrambleNote";

const settled = (was: ScrambleState | null) =>
  was?.kind === "wrong" || (was?.kind === "following" && was.done === was.total);

function noteFor(state: ScrambleState | null, armed: boolean, total: number): ScrambleNoteState | null {
  if (state?.kind === "wrong") return { kind: "wrong", slip: state.slip, total };
  if (!armed) return null;
  if (state?.kind !== "following") return { kind: "unchecked" };
  return state.done < state.total ? { kind: "short", done: state.done, total: state.total } : null;
}

export function useScrambleCheck(options: { platform: AnalysisPlatform | null; scramble: string | null }) {
  const { platform, scramble } = options;
  const [state, setState] = useState<ScrambleState | null>(null);
  const [armed, setArmed] = useState(false);
  const [ignored, setIgnored] = useState(false);
  const worker = useRef<WorkerLink<ToFollow, FromFollow> | null>(null);
  const following = useRef<string | null>(null);
  const lastAt = useRef(-Infinity);
  const note =
    platform === null || scramble === null
      ? null
      : ignored
        ? ({ kind: "ignored" } as const)
        : noteFor(state, armed, scramble.split(" ").length);
  const latest = useRef({ note, ignored });
  useLayoutEffect(() => {
    latest.current = { note, ignored };
  });

  useEffect(() => {
    if (!platform) return;
    const made = platform.startFollow();
    worker.current = made;
    made.listen(
      (message) => {
        if (message.scramble !== following.current) return;
        if (message.type === "failed") following.current = null;
        else setState((was) => (message.state.kind === "unsure" && settled(was) ? was : message.state));
      },
      () => (following.current = null),
    );
    return () => {
      made.stop();
      worker.current = null;
    };
  }, [platform]);

  useEffect(() => {
    if (!platform || !scramble) return;
    following.current = scramble;
    worker.current?.post({ type: "start", scramble });
    return () => {
      following.current = null;
      setState(null);
      setIgnored(false);
    };
  }, [platform, scramble]);

  const wants = useCallback((at: number) => {
    if (following.current === null || latest.current.ignored || document.hidden) return false;
    lastAt.current = at;
    return true;
  }, []);
  const take = useCallback((readings: Reading[]): Reading[] => {
    const mine = readings.filter((r) => r.at <= lastAt.current);
    if (mine.length === 0) return readings;
    if (following.current !== null) worker.current?.post({ type: "readings", readings: mine });
    return readings.filter((r) => r.at > lastAt.current);
  }, []);
  const ignore = useCallback(() => {
    const kind = latest.current.note?.kind;
    if (kind !== "wrong" && kind !== "short") return false;
    latest.current.ignored = true;
    setIgnored(true);
    return true;
  }, []);
  const isIgnored = useCallback(() => latest.current.ignored, []);

  return { note, wants, take, ignore, isIgnored, setArmed };
}
