import { useCallback, useEffect, useRef, useState } from "react";
import type { Platform } from "../platform/browser";
import { goOn, here, startTrail, step, type Trail } from "./trail";

export function useScrambles(deps: Pick<Platform, "nextScramble">) {
  const [trail, setTrail] = useState<Trail<string>>(startTrail);
  const [waiting, setWaiting] = useState(true);
  const [nextUp, setNextUp] = useState<string | null>(null);
  const request = useRef(0);
  const upcoming = useRef<Promise<string> | null>(null);

  const put = useCallback((change: (was: Trail<string>) => Trail<string>) => {
    request.current++;
    setTrail(change);
    setWaiting(false);
  }, []);
  const fetch = useCallback(() => {
    const mine = ++request.current;
    const wanted = upcoming.current ?? deps.nextScramble();
    upcoming.current = null;
    void wanted.then((next) => {
      if (mine === request.current) put((was) => goOn(was, next));
      upcoming.current ??= deps.nextScramble();
      void upcoming.current.then(setNextUp);
    });
  }, [deps, put]);
  const fresh = useCallback(() => {
    setWaiting(true);
    fetch();
  }, [fetch]);
  useEffect(fetch, [fetch]);

  const earlier = waiting ? null : step(trail, -1);
  const later = waiting ? null : step(trail, 1);
  return {
    scramble: waiting ? null : here(trail),
    nextUp,
    fresh,
    again: (old: string) => (old ? put((was) => goOn(was, old)) : fresh()),
    previous: earlier && (() => put(() => earlier)),
    next: waiting ? null : later ? () => put(() => later) : fresh,
  };
}
