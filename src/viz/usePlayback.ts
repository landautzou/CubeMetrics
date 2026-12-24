import { useCallback, useEffect, useRef, useState } from "react";
import { slotCount, startOf, stepAt, type Run, type Timeline } from "../analysis/playback";
import type { AnalysisRecord } from "../storage/solveStore";

export type Whose = "yours" | "better";

const HOLD_BEFORE_PLAY = 300;
const SEEK_SLACK = 0.002;
const SLOWEST_VIDEO = 0.0625;
const FASTEST_VIDEO = 16;

function setRate(video: HTMLVideoElement, rate: number) {
  video.playbackRate = Math.min(FASTEST_VIDEO, Math.max(SLOWEST_VIDEO, rate));
}

interface Playing {
  whose: Whose;
  status: "paused" | "holding" | "playing" | "ended";
  step: number;
  at: number;
  slots: number;
  movedTo: number | null;
}

export function usePlayback(options: {
  record: AnalysisRecord;
  line: Timeline;
  better: readonly (Run | null)[];
  tps: number;
  rate: number;
  opensOn: { step: number; whose: Whose };
}) {
  const { record, line, better, tps, rate } = options;
  const { steps } = record;
  const end = Math.max(record.ms, record.moves.at(-1)?.at ?? 0);
  const offset = record.videoStart ?? 0;
  const [play, setPlay] = useState<Playing>(() => {
    const step = Math.min(options.opensOn.step, steps.length - 1);
    return {
      whose: better[step] ? options.opensOn.whose : "yours",
      status: "paused",
      step,
      at: startOf(steps[step]!, line),
      slots: 0,
      movedTo: null,
    };
  });
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const latest = useRef(play);
  const cued = useRef<number | null>(null);
  useEffect(() => {
    latest.current = play;
  });

  const cue = useCallback(
    (element: HTMLVideoElement | null, at: number) => {
      if (!element) return;
      element.pause();
      cued.current = Math.max(0, (at - offset) / 1000);
      element.currentTime = cued.current;
    },
    [offset],
  );

  useEffect(() => {
    if (!video) return;
    const at = () => Math.min(end, Math.max(0, video.currentTime * 1000 + offset));
    const isPlaying = (was: Playing) => was.whose === "yours" && was.status === "playing";
    const onSeek = () => {
      if (cued.current !== null && Math.abs(video.currentTime - cued.current) < SEEK_SLACK) return;
      cued.current = null;
      setPlay((was) => ({
        whose: "yours",
        status: isPlaying(was) ? "playing" : "paused",
        step: stepAt(steps, at()),
        at: at(),
        slots: 0,
        movedTo: at(),
      }));
    };
    const onPlay = () =>
      setPlay((was) =>
        isPlaying(was)
          ? was
          : { whose: "yours", status: "playing", step: stepAt(steps, at()), at: at(), slots: 0, movedTo: null },
      );
    const onPause = () => setPlay((was) => (isPlaying(was) ? { ...was, status: "paused" } : was));
    video.addEventListener("seeked", onSeek);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    return () => {
      video.removeEventListener("seeked", onSeek);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
    };
  }, [video, end, offset, steps]);

  useEffect(() => {
    if (!video) return;
    const { at, status, whose } = latest.current;
    cue(video, at);
    if (status === "playing" && whose === "yours") void Promise.resolve(video.play()).catch(() => {});
  }, [video, cue]);

  const { status, whose, step } = play;
  const holding = status === "holding" ? play : null;
  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => {
      setPlay((was) => ({ ...was, status: "playing" }));
      if (!video || holding.whose === "better") return;
      Promise.resolve(video.play()).catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setPlay((was) => ({ ...was, status: "paused" }));
      });
    }, HOLD_BEFORE_PLAY);
    return () => clearTimeout(timer);
  }, [holding, video]);

  const run = better[step] ?? null;
  const speed = useRef({ tps, rate });
  useEffect(() => {
    speed.current = { tps, rate };
  }, [tps, rate]);
  useEffect(() => {
    if (video) setRate(video, rate);
  }, [video, rate]);

  useEffect(() => {
    if (status !== "playing") return;
    const allSlots = run ? slotCount(run.moves) : 0;
    let last = performance.now();
    let frame = requestAnimationFrame(function tick() {
      const now = performance.now();
      const passed = now - last;
      last = now;
      setPlay((was) => {
        if (was.status !== "playing") return was;
        if (was.whose === "better") {
          const slots = Math.min(allSlots, was.slots + (passed * speed.current.tps) / 1000);
          return { ...was, slots, status: slots >= allSlots ? "ended" : "playing" };
        }
        const at = Math.min(end, video ? video.currentTime * 1000 + offset : was.at + passed * speed.current.rate);
        const ended = video ? video.ended : at >= end;
        const next = at > steps[was.step]!.end ? stepAt(steps, at) : was.step;
        return { ...was, at, step: next, status: ended ? "ended" : "playing" };
      });
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [status, run, video, end, offset, steps]);

  const go = (index: number, wanted: Whose) => {
    const at = startOf(steps[index]!, line);
    cue(video, at);
    setPlay({
      whose: better[index] ? wanted : "yours",
      status: "holding",
      step: index,
      at,
      slots: 0,
      movedTo: null,
    });
  };
  const toggle = () => {
    if (status === "ended") return go(step, whose);
    if (status !== "paused") video?.pause();
    setPlay((was) => ({ ...was, status: was.status === "paused" ? "holding" : "paused" }));
  };
  const seek = (at: number) => {
    cue(video, at);
    setPlay({ whose: "yours", status: "paused", step: stepAt(steps, at), at, slots: 0, movedTo: at });
  };
  return { ...play, run, running: status === "holding" || status === "playing", go, toggle, seek, setVideo };
}
