import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Platform } from "../platform/browser";

const AGAIN_MS = 5_000;

const wasStopped = (error: unknown) => error instanceof DOMException && error.name === "AbortError";

export function usePhone(
  phone: Platform["phone"],
  now: { wanted: boolean; free: boolean; connected: boolean; onFound: () => void },
) {
  const { wanted, free, connected } = now;
  const [unreachable, setUnreachable] = useState(false);
  const trying = useRef(false);
  const latest = useRef(now);
  useLayoutEffect(() => {
    latest.current = now;
  });
  useEffect(() => {
    if (connected) trying.current = false;
  }, [connected]);

  const waiting = wanted && free && !unreachable;
  useEffect(() => {
    if (!phone || !waiting) return;
    const looking = new AbortController();
    let again: ReturnType<typeof setTimeout> | undefined;
    const look = () =>
      phone.find(looking.signal).then(
        () => {
          if (looking.signal.aborted) return;
          trying.current = true;
          latest.current.onFound();
        },
        (error: unknown) => {
          if (!wasStopped(error) && !looking.signal.aborted) again = setTimeout(look, AGAIN_MS);
        },
      );
    void look();
    return () => {
      looking.abort();
      clearTimeout(again);
    };
  }, [phone, waiting]);

  const foundButMissing = useCallback(() => {
    if (!trying.current) return false;
    trying.current = false;
    setUnreachable(true);
    return true;
  }, []);
  const tryAgain = useCallback(() => setUnreachable(false), []);
  return { foundButMissing, tryAgain };
}
