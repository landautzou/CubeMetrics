import { useCallback, useEffect, useRef, useState } from "react";
import type { Platform, Recording } from "../platform/browser";

export interface Footage {
  solveId: number;
  video: Blob;
  label: string;
  saving: boolean;
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function useFootage(record: Platform["record"], stream: MediaStream | null, report: (text: string) => void) {
  const recording = useRef<Recording | null>(null);
  const take = useRef(0);
  const [footage, setFootage] = useState<Footage | null>(null);

  const discard = useCallback(() => {
    take.current++;
    setFootage(null);
  }, []);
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
      done.stop().then(
        (video) => mine === take.current && setFootage({ solveId, video, label: "this solve's video", saving: false }),
        (error: unknown) => report(`The solve could not be recorded: ${reason(error)}`),
      );
    },
    [report],
  );
  const offer = useCallback((solveId: number, video: Blob, label: string) => {
    take.current++;
    setFootage({ solveId, video, label, saving: false });
  }, []);
  const saving = useCallback((now: boolean) => setFootage((shown) => (shown ? { ...shown, saving: now } : shown)), []);

  useEffect(() => cancel, [stream, cancel]);

  return { footage, start, cancel, finish, offer, discard, saving };
}
