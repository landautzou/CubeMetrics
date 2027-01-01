import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { AnalysisPlatform } from "../platform/browser";
import type { TimerEvent, TimerState } from "../timer/timer";
import type { CubeSight } from "../hands/cube";
import { createHandsFree, type HandsSignal } from "../hands/handsFree";
import { createLearner, type Learned, type LearnStep, type Learner } from "../hands/learn";
import { NOTHING_SEEN, watch, wristsOf } from "../hands/live";
import { around, FIRST_ZONES, smallSize, UPRIGHT_ZONES, type Places, type Zones } from "../hands/places";
import type { Patch } from "../hands/wrists";
import type { FrameWatcher } from "./useAnalysis";

const MOST_WAITING = 3;
const UNREADABLE = "This camera's pictures can't be read for the hands-free timer.";
const FROM_CUBE =
  "Your hands were not seen landing, so this time came from the cube and can be 0.05 s off. If it keeps happening, go through ☰ → Camera → Set up camera → Hands-free again.";

export type Lesson = LearnStep | Learned | null;

function follow(places: Places, endsSolved: () => boolean) {
  const wrists = wristsOf(places);
  const hands = createHandsFree(endsSolved);
  return {
    area: wrists.area,
    hands,
    see: (at: number, picture: Patch) => hands.see({ type: "wrists", at, ...wrists.see(at, picture, hands.solving()) }),
  };
}

export function useHandsFree(options: {
  watcherRef: RefObject<FrameWatcher | null>;
  smallPicture: AnalysisPlatform["smallPicture"];
  cameraId: string | null;
  upright: boolean;
  places: Places | null;
  onPlaces: (places: Places) => void;
  stream: MediaStream | null;
  on: boolean;
  setupOpen: boolean;
  blocked: () => boolean;
  endsSolved: () => boolean;
  currentPhase: () => TimerState["phase"];
  dispatch: (event: TimerEvent) => void;
  notify: (text: string) => void;
}) {
  const { watcherRef, smallPicture, cameraId, upright, places, stream, on, setupOpen } = options;
  const [moved, setMoved] = useState<{ cameraId: string | null; upright: boolean; zones: Zones } | null>(null);
  const movedHere = moved?.cameraId === cameraId && moved.upright === upright;
  const zones = movedHere ? moved.zones : (places?.zones ?? (upright ? UPRIGHT_ZONES : FIRST_ZONES));
  const [lesson, setLesson] = useState<Lesson>(null);
  const [seenNow, setSeenNow] = useState(NOTHING_SEEN);
  const watching = useRef<ReturnType<typeof watch> | null>(null);
  const learner = useRef<{ learner: Learner; area: ReturnType<typeof around> } | null>(null);
  const following = useRef<ReturnType<typeof follow> | null>(null);
  const latest = useRef(options);
  useLayoutEffect(() => {
    latest.current = options;
  });

  const release = useCallback(() => void following.current?.hands.see({ type: "release" }), []);

  const usable = stream !== null && smallPicture !== undefined;
  const timing = usable && on && places !== null;
  useEffect(() => {
    if (!smallPicture || !usable || !(timing || setupOpen)) return;
    let live = true;
    let waiting = 0;
    let offset = Infinity;
    let inOrder = Promise.resolve();
    let told = false;

    const say = (signals: HandsSignal[]) => {
      const { dispatch, currentPhase, notify } = latest.current;
      for (const signal of signals) {
        dispatch({ type: "hands", at: signal.at + offset, did: signal.did });
        if (signal.did === "started" && currentPhase() !== "solving") release();
        if (signal.did === "stopped" && signal.from === "cube") notify(FROM_CUBE);
      }
    };
    const teach = (at: number, picture: Patch) => {
      const { learner: teaching, area } = learner.current!;
      const now = teaching.see(at, picture, area);
      setLesson((was) =>
        was && "step" in was && "step" in now && was.step === now.step && was.round === now.round ? was : now,
      );
      if ("step" in now) return;
      learner.current = null;
      if (!now.ok) return;
      latest.current.onPlaces(now.places);
    };
    const forget = () => {
      if (following.current) latest.current.dispatch({ type: "hands", at: 0, did: "unready" });
      following.current = null;
    };
    const seeing = () => {
      if (learner.current) return learner.current.area;
      if (setupOpen && places) return (watching.current ??= watch(places)).area;
      if (!timing) return null;
      const { blocked, currentPhase } = latest.current;
      if (blocked() && currentPhase() !== "solving") {
        forget();
        return null;
      }
      return (following.current ??= follow(places!, () => latest.current.endsSolved())).area;
    };
    const seen = (picture: Patch | null, at: number, area: ReturnType<typeof around>) => {
      waiting--;
      if (!live) return;
      if (!picture) {
        if (!told) latest.current.notify(UNREADABLE);
        told = true;
      } else if (learner.current?.area === area) teach(at, picture);
      else if (watching.current?.area === area) {
        const next = watching.current.see(at, picture);
        setSeenNow((was) =>
          was.left === next.left && was.right === next.right && was.cube === next.cube ? was : next,
        );
      } else if (following.current?.area === area) say(following.current.see(at, picture));
    };

    const mine: FrameWatcher = {
      frame: (frame, at, arrivedAt) => {
        offset = Math.min(offset, arrivedAt - at);
        const area = seeing();
        if (!area || waiting >= MOST_WAITING) return;
        waiting++;
        const copy = frame.clone();
        const picture = smallPicture(copy, area)
          .catch(() => null)
          .finally(() => copy.close());
        inOrder = inOrder.then(async () => seen(await picture, at, area));
      },
      landing: () => following.current?.hands.landing() ?? false,
      wantsCube: () =>
        learner.current !== null || watching.current !== null || (following.current?.hands.needsCube() ?? false),
      cube: (sights: CubeSight[]) => {
        for (const sight of sights) {
          learner.current?.learner.cube(sight);
          watching.current?.cube(sight);
          if (following.current) say(following.current.hands.see({ type: "cube", ...sight }));
        }
      },
    };
    watcherRef.current = mine;
    return () => {
      live = false;
      forget();
      learner.current = null;
      watching.current = null;
      setSeenNow(NOTHING_SEEN);
      if (watcherRef.current === mine) watcherRef.current = null;
    };
  }, [watcherRef, usable, timing, setupOpen, smallPicture, places, cameraId, release]);

  const onLearn = useCallback(() => {
    watching.current = null;
    learner.current = { learner: createLearner(zones, upright), area: around(zones, smallSize(upright)) };
    setLesson({ step: "rest", round: 1, rounds: 3 });
  }, [zones, upright]);
  const onZones = useCallback(
    (next: Zones) => {
      learner.current = null;
      setLesson(null);
      setMoved({ cameraId, upright, zones: next });
    },
    [cameraId, upright],
  );
  const stopLesson = useCallback(() => {
    learner.current = null;
    setLesson(null);
  }, []);

  const learning = lesson !== null && "step" in lesson;
  const seen = places !== null && places.zones === zones && !learning ? seenNow : null;

  return useMemo(
    () => ({ release, setup: { stream, upright, zones, lesson, seen, onZones, onLearn }, stopLesson }),
    [release, stream, upright, zones, lesson, seen, onZones, onLearn, stopLesson],
  );
}
