import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Platform } from "../platform/browser";
import {
  FRAMES_TO_MEASURE,
  classifyFrameRate,
  measureFrameRate,
  type FrameRateStandard,
  type FrameSample,
} from "../video/frameRate";

export type CaptureSource =
  { kind: "camera"; stream: MediaStream } | { kind: "file"; name: string; url: string; release: () => void };

export type Capture =
  | { status: "closed" }
  | { status: "choosing" }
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
  | { status: "rejected"; source: CaptureSource | null; reason: string };

type CaptureAction =
  | { type: "open" }
  | { type: "close" }
  | { type: "opening" }
  | { type: "source"; source: CaptureSource }
  | { type: "refused"; reason: string }
  | { type: "frame"; frame: FrameSample };

const CLOSED: Capture = { status: "closed" };

function slowFootage(fps: number, source: CaptureSource): string {
  const measured = `Measured ${fps.toFixed(1)} fps; reconstruction needs 30 or 60 fps footage.`;
  return source.kind === "camera" ? `${measured} Low light lowers a webcam's frame rate, so add light.` : measured;
}

function cameraRefusal(error: unknown): string {
  if (error instanceof DOMException && error.name === "NotAllowedError")
    return "Camera access was denied. Allow the camera for this page, then choose Webcam again.";
  return "No camera could be opened. Check that one is connected and not in use by another program.";
}

function measure(capture: Extract<Capture, { status: "measuring" }>, frame: FrameSample): Capture {
  const times = [...capture.times, frame.time].slice(-FRAMES_TO_MEASURE);
  const fps = times.length < FRAMES_TO_MEASURE ? null : measureFrameRate(times);
  if (fps === null) return { ...capture, times };
  const verdict = classifyFrameRate(fps);
  if (verdict.kind === "rejected")
    return { status: "rejected", source: capture.source, reason: slowFootage(fps, capture.source) };
  const { standard } = verdict;
  return { status: "accepted", source: capture.source, fps, standard, width: frame.width, height: frame.height };
}

function reduce(capture: Capture, action: CaptureAction): Capture {
  switch (action.type) {
    case "open":
      return capture.status === "closed" ? { status: "choosing" } : capture;
    case "close":
      return CLOSED;
    case "opening":
      return { status: "opening" };
    case "source":
      return { status: "measuring", source: action.source, times: [] };
    case "refused":
      return { status: "rejected", source: null, reason: action.reason };
    case "frame":
      return capture.status === "measuring" ? measure(capture, action.frame) : capture;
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

export function useCapture(deps: Pick<Platform, "openCamera" | "openVideoFile">) {
  const [capture, dispatch] = useReducer(reduce, CLOSED);
  const request = useRef(0);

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

  const open = useCallback(() => dispatch({ type: "open" }), []);
  const close = useCallback(() => {
    request.current++;
    dispatch({ type: "close" });
  }, []);
  const camera = useCallback(() => {
    const mine = ++request.current;
    dispatch({ type: "opening" });
    deps.openCamera().then(
      (stream) => {
        if (mine === request.current) dispatch({ type: "source", source: { kind: "camera", stream } });
        else stopStream(stream);
      },
      (error: unknown) => {
        if (mine === request.current) dispatch({ type: "refused", reason: cameraRefusal(error) });
      },
    );
  }, [deps]);
  const file = useCallback(
    (chosen: File) => {
      request.current++;
      const { url, release } = deps.openVideoFile(chosen);
      dispatch({ type: "source", source: { kind: "file", name: chosen.name, url, release } });
    },
    [deps],
  );
  const frame = useCallback((sample: FrameSample) => dispatch({ type: "frame", frame: sample }), []);

  return { capture, source, open, close, camera, file, frame };
}
