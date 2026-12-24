import { useCallback, useEffect, useRef, useState } from "react";
import type { FromFollow, ToFollow } from "../analysis/followProtocol";
import type { AnalysisPlatform } from "../platform/browser";
import type { WorkerLink } from "../platform/analysis";
import type { ScrambleState } from "../tracking/follow";
import type { Reading } from "../tracking/readings";
import type { ScrambleNoteState } from "../viz/ScrambleNote";

function noteFor(state: ScrambleState | null, armed: boolean, total: number): ScrambleNoteState | null {
  if (state?.kind === "wrong") return { kind: "wrong", slip: state.slip, total };
  if (state?.kind === "lost") return { kind: "lost" };
  if (!armed) return null;
  if (state?.kind !== "following" || state.done === 0) return { kind: "unchecked" };
  return state.done < state.total ? { kind: "short", done: state.done, total: state.total } : null;
}

export function useScrambleCheck(options: { platform: AnalysisPlatform | null; scramble: string | null }) {
  const { platform, scramble } = options;
  const [state, setState] = useState<ScrambleState | null>(null);
  const [armed, setArmed] = useState(false);
  const worker = useRef<WorkerLink<ToFollow, FromFollow> | null>(null);
  const following = useRef<string | null>(null);
  const lastAt = useRef(-Infinity);
  const latest = useRef<ScrambleState | null>(null);
  const made = useRef<string | null>(null);
  const heard = useCallback((next: ScrambleState | null) => {
    latest.current = next;
    setState(next);
  }, []);

  useEffect(() => {
    if (!platform) return;
    const started = platform.startFollow();
    worker.current = started;
    started.listen(
      (message) => {
        if (message.scramble !== following.current) return;
        if (message.type === "failed") following.current = null;
        else if (message.state.kind !== "unsure") heard(message.state);
      },
      () => (following.current = null),
    );
    return () => {
      started.stop();
      worker.current = null;
    };
  }, [platform, heard]);

  useEffect(() => {
    if (!platform || !scramble) return;
    following.current = scramble;
    worker.current?.post({ type: "start", scramble });
    return () => {
      following.current = null;
      made.current = null;
      heard(null);
    };
  }, [platform, scramble, heard]);

  const wants = useCallback((at: number) => {
    if (following.current === null || document.hidden) return false;
    lastAt.current = at;
    return true;
  }, []);
  const take = useCallback((readings: Reading[]): Reading[] => {
    const mine = readings.filter((r) => r.at <= lastAt.current);
    if (mine.length === 0) return readings;
    if (following.current !== null) worker.current?.post({ type: "readings", readings: mine });
    return readings.filter((r) => r.at > lastAt.current);
  }, []);
  const giveBack = useCallback((readings: Reading[]) => {
    if (following.current !== null && readings.length > 0) worker.current?.post({ type: "readings", readings });
  }, []);
  const arm = useCallback((): string | null => {
    const now = latest.current;
    made.current = now?.kind === "wrong" ? now.slip.made.join(" ") : null;
    setArmed(true);
    return made.current;
  }, []);
  const disarm = useCallback(() => setArmed(false), []);
  const startedFrom = useCallback((): { made: string | null; wrong: boolean } => {
    const now = latest.current;
    const partway = now?.kind === "following" && now.done > 0 && now.done < now.total;
    const wrong = now?.kind === "wrong" || now?.kind === "lost" || partway;
    return { made: made.current, wrong: made.current === null && wrong };
  }, []);

  const note = platform === null || scramble === null ? null : noteFor(state, armed, scramble.split(" ").length);
  return { note, wants, take, giveBack, arm, disarm, startedFrom };
}
