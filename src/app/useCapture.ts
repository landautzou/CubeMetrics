import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from "react";
import type { Platform } from "../platform/browser";
import {
  FRAMES_TO_MEASURE,
  classifyFrameRate,
  measureFrameRate,
  type FrameRateStandard,
  type FrameSample,
} from "../video/frameRate";
import { cameraOf, type CameraChoice } from "../video/cameras";

export type CaptureSource =
  { kind: "camera"; stream: MediaStream } | { kind: "file"; name: string; url: string; release: () => void };

export type Capture =
  | { status: "closed" }
  | { status: "opening" }
  | { status: "measuring"; source: CaptureSource; times: number[] }
  | {
      status: "accepted";
      source: CaptureSource;
      fps: number;
      standard: FrameRateStandard;
      width: number;
      height: number;
    }
  | { status: "rejected"; source: CaptureSource | null; problem: CaptureProblem };

export type CaptureProblem =
  | { kind: "slow"; fps: number; setTo: number | null }
  | { kind: "denied" }
  | { kind: "unavailable" }
  | { kind: "unplayable" };

type CaptureAction =
  | { type: "close" }
  | { type: "opening" }
  | { type: "source"; source: CaptureSource }
  | { type: "refused"; problem: CaptureProblem }
  | { type: "frame"; frame: FrameSample; recent: readonly number[] }
  | { type: "unplayable" };

const CLOSED: Capture = { status: "closed" };

function cameraRefusal(error: unknown): CaptureProblem {
  return error instanceof DOMException && error.name === "NotAllowedError"
    ? { kind: "denied" }
    : { kind: "unavailable" };
}

const NOT_THERE = ["OverconstrainedError", "NotFoundError"];
const isNotThere = (error: unknown) => NOT_THERE.includes((error as { name?: string } | null)?.name ?? "");

function cameraSetTo(source: CaptureSource): number | null {
  if (source.kind !== "camera") return null;
  return source.stream.getVideoTracks()[0]?.getSettings().frameRate ?? null;
}

function measure(capture: Extract<Capture, { status: "measuring" }>, frame: FrameSample): Capture {
  const times = [...capture.times, frame.time].slice(-FRAMES_TO_MEASURE);
  const fps = times.length < FRAMES_TO_MEASURE ? null : measureFrameRate(times);
  if (fps === null) return { ...capture, times };
  const verdict = classifyFrameRate(fps);
  if (verdict.kind === "rejected")
    return {
      status: "rejected",
      source: capture.source,
      problem: { kind: "slow", fps, setTo: cameraSetTo(capture.source) },
    };
  const { standard } = verdict;
  return { status: "accepted", source: capture.source, fps, standard, width: frame.width, height: frame.height };
}

function measureAgain(
  capture: Extract<Capture, { status: "rejected" }>,
  frame: FrameSample,
  recent: readonly number[],
): Capture {
  const { source, problem } = capture;
  if (source?.kind !== "camera" || problem.kind !== "slow") return capture;
  const again = measure({ status: "measuring", source, times: recent.slice(0, -1) }, frame);
  return again.status === "accepted" ? again : capture;
}

function reduce(capture: Capture, action: CaptureAction): Capture {
  switch (action.type) {
    case "close":
      return CLOSED;
    case "opening":
      return { status: "opening" };
    case "source":
      return { status: "measuring", source: action.source, times: [] };
    case "refused":
      return { status: "rejected", source: null, problem: action.problem };
    case "frame":
      if (capture.status === "rejected") return measureAgain(capture, action.frame, action.recent);
      return capture.status === "measuring" ? measure(capture, action.frame) : capture;
    case "unplayable":
      return capture.status === "measuring" && capture.source.kind === "file"
        ? { status: "rejected", source: capture.source, problem: { kind: "unplayable" } }
        : capture;
  }
}

function sourceOf(capture: Capture): CaptureSource | null {
  return "source" in capture ? capture.source : null;
}

function stopStream(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

function letGo(source: CaptureSource) {
  if (source.kind === "camera") stopStream(source.stream);
  else source.release();
}

export function useCapture(
  deps: Pick<Platform, "openCamera" | "openVideoFile">,
  options: { chosen: CameraChoice | null; onMissing: (wanted: CameraChoice) => void },
) {
  const [capture, dispatch] = useReducer(reduce, CLOSED);
  const latest = useRef({ ...options, status: capture.status });
  useLayoutEffect(() => {
    latest.current = { ...options, status: capture.status };
  });
  const request = useRef(0);
  const recent = useRef<number[]>([]);

  const source = sourceOf(capture);
  useEffect(() => {
    if (source) return () => letGo(source);
  }, [source]);

  useEffect(
    () => () => {
      request.current++;
    },
    [],
  );

  const close = useCallback(() => {
    request.current++;
    dispatch({ type: "close" });
  }, []);
  const open = useCallback(
    (wanted: CameraChoice | null) => {
      const mine = ++request.current;
      dispatch({ type: "opening" });
      const orDefault = async (error: unknown) => {
        if (!wanted?.id || !isNotThere(error) || mine !== request.current) throw error;
        const stream = await deps.openCamera();
        if (mine === request.current) latest.current.onMissing(wanted);
        return stream;
      };
      const opened = wanted?.id ? deps.openCamera(wanted.id).catch(orDefault) : deps.openCamera();
      opened.then(
        (stream) => {
          if (mine === request.current) dispatch({ type: "source", source: { kind: "camera", stream } });
          else stopStream(stream);
        },
        (error: unknown) => {
          if (mine === request.current) dispatch({ type: "refused", problem: cameraRefusal(error) });
        },
      );
    },
    [deps],
  );
  const camera = useCallback(() => open(latest.current.chosen), [open]);
  useEffect(() => {
    if (source?.kind !== "camera") return;
    const { stream } = source;
    const track = stream.getVideoTracks()[0];
    const ended = () => {
      if (latest.current.status === "accepted") open(cameraOf(stream));
      else dispatch({ type: "refused", problem: { kind: "unavailable" } });
    };
    track?.addEventListener("ended", ended);
    return () => track?.removeEventListener("ended", ended);
  }, [source, open]);
  const file = useCallback(
    (chosen: File): CaptureSource => {
      request.current++;
      const { url, release } = deps.openVideoFile(chosen);
      const source: CaptureSource = { kind: "file", name: chosen.name, url, release };
      dispatch({ type: "source", source });
      return source;
    },
    [deps],
  );
  const frame = useCallback((sample: FrameSample) => {
    recent.current = [...recent.current, sample.time].slice(-FRAMES_TO_MEASURE);
    dispatch({ type: "frame", frame: sample, recent: recent.current });
  }, []);
  const unplayable = useCallback(() => dispatch({ type: "unplayable" }), []);

  return { capture, source, close, camera, open, file, frame, unplayable };
}
