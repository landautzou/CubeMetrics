import { useCallback, useEffect, useRef, useState } from "react";
import type { Platform, Recording } from "../platform/browser";

export interface Footage {
  solveId: number;
  video: Blob;
  label: string;
  saving: boolean;
}

interface Tail {
  solveId: number;
  recording: Recording;
  timer: ReturnType<typeof setTimeout>;
}

const RECORD_PAST_STOP_MS = 500;

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function useFootage(record: Platform["record"], stream: MediaStream | null, report: (text: string) => void) {
  const recording = useRef<Recording | null>(null);
  const tail = useRef<Tail | null>(null);
  const take = useRef(0);
  const [footage, setFootage] = useState<Footage | null>(null);

  const dropTail = useCallback(() => {
    if (!tail.current) return;
    clearTimeout(tail.current.timer);
    tail.current.recording.cancel();
    tail.current = null;
  }, []);
  const discard = useCallback(() => {
    dropTail();
    take.current++;
    setFootage(null);
  }, [dropTail]);
  const forget = useCallback(
    (solveId: number) => {
      if (tail.current?.solveId === solveId || footage?.solveId === solveId) discard();
    },
    [footage, discard],
  );
  const cancel = useCallback(() => {
    recording.current?.cancel();
    recording.current = null;
  }, []);
  const start = useCallback(() => {
    if (recording.current || !stream) return;
    try {
      recording.current = record(stream);
    } catch (error) {
      report(`The solve could not be recorded: ${reason(error)}`);
    }
  }, [record, stream, report]);
  const finish = useCallback(
    (solveId: number) => {
      const done = recording.current;
      recording.current = null;
      if (!done) return;
      const mine = take.current;
      const stop = () => {
        tail.current = null;
        done.stop().then(
          (video) =>
            mine === take.current && setFootage({ solveId, video, label: "this solve's video", saving: false }),
          (error: unknown) => report(`The solve could not be recorded: ${reason(error)}`),
        );
      };
      tail.current = { solveId, recording: done, timer: setTimeout(stop, RECORD_PAST_STOP_MS) };
    },
    [report],
  );
  const offer = useCallback(
    (solveId: number, video: Blob, label: string) => {
      dropTail();
      take.current++;
      setFootage({ solveId, video, label, saving: false });
    },
    [dropTail],
  );
  const saving = useCallback((now: boolean) => setFootage((shown) => (shown ? { ...shown, saving: now } : shown)), []);

  useEffect(() => cancel, [stream, cancel]);
  useEffect(() => dropTail, [dropTail]);

  return { footage, start, cancel, finish, offer, discard, forget, saving };
}
