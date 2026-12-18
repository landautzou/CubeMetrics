import { useCallback, useEffect, useRef, useState } from "react";
import type { Platform, Recording } from "../platform/browser";

export interface Footage {
  solveId: number;
  video: Blob;
  saving: boolean;
}

type Taken = Footage & { stream: MediaStream };

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function useFootage(record: Platform["record"], stream: MediaStream | null, report: (text: string) => void) {
  const recording = useRef<Recording | null>(null);
  const take = useRef(0);
  const [taken, setTaken] = useState<Taken | null>(null);

  const discard = useCallback(() => {
    take.current++;
    setTaken(null);
  }, []);
  const cancel = useCallback(() => {
    recording.current?.cancel();
    recording.current = null;
  }, []);
  const start = useCallback(() => {
    discard();
    if (recording.current || !stream) return;
    try {
      recording.current = record(stream);
    } catch (error) {
      report(`The solve could not be recorded: ${reason(error)}`);
    }
  }, [discard, record, stream, report]);
  const finish = useCallback(
    (solveId: number) => {
      const done = recording.current;
      recording.current = null;
      if (!done || !stream) return;
      const mine = take.current;
      done.stop().then(
        (video) => mine === take.current && setTaken({ solveId, video, saving: false, stream }),
        (error: unknown) => report(`The solve could not be recorded: ${reason(error)}`),
      );
    },
    [stream, report],
  );
  const saving = useCallback((now: boolean) => setTaken((shown) => (shown ? { ...shown, saving: now } : shown)), []);

  useEffect(() => cancel, [stream, cancel]);

  const footage: Footage | null = taken && taken.stream === stream ? taken : null;
  return { footage, start, cancel, finish, discard, saving };
}
