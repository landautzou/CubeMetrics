import { cameraOf } from "../video/cameras";
import { PHONE } from "../video/phone";
import { FRAMES_TO_MEASURE } from "../video/frameRate";
import type { CameraView } from "../viz/CameraPanel";
import type { Capture, CaptureProblem, CaptureSource } from "./useCapture";

function describeProblem(
  problem: CaptureProblem,
  source: CaptureSource["kind"] | "phone",
): { title: string; text: string } {
  switch (problem.kind) {
    case "slow": {
      const fps = problem.fps.toFixed(1);
      const measured = `Measured ${fps} fps; reconstruction needs 30 or 60 fps footage.`;
      const setTo = problem.setTo === null ? null : Math.round(problem.setTo);
      return {
        title: `${fps} fps · too slow`,
        text:
          source === "phone"
            ? `${measured} Move the phone and the computer closer to the Wi-Fi router, close other apps on the phone, and add light.`
            : source !== "camera"
              ? measured
              : setTo !== null && setTo >= 28.5
                ? `Your webcam is set to ${setTo} fps but sends only ${fps} fps. Reconstruction needs 30 or 60 fps. Turn off Low Light Compensation in the camera's settings, or add light.`
                : `${measured} Low light lowers a webcam's frame rate, so add light.`,
      };
    }
    case "denied":
      return {
        title: "Camera blocked",
        text: "Camera access was denied. Allow the camera for this page, then turn it on from the ☰ menu.",
      };
    case "unplayable":
      return {
        title: "Can't play",
        text: "This browser can't play this video. Try an MP4 (H.264) or WebM file.",
      };
    case "unavailable":
      return {
        title: "No camera",
        text: "No camera could be opened. Check that one is connected and not in use by another program, or upload a video from the ☰ menu.",
      };
  }
}

function shownSource(source: CaptureSource | null): CameraView["source"] {
  if (source === null) return { kind: "camera" };
  return source.kind === "file"
    ? { kind: "file", name: source.name }
    : { kind: "camera", name: cameraOf(source.stream).name };
}

export function cameraView(capture: Capture): CameraView | null {
  switch (capture.status) {
    case "closed":
      return null;
    case "opening":
      return { source: { kind: "camera" }, state: { kind: "opening" } };
    case "measuring":
      return {
        source: shownSource(capture.source),
        state: { kind: "measuring", frames: capture.times.length, of: FRAMES_TO_MEASURE },
      };
    case "accepted": {
      const { standard, width, height } = capture;
      return { source: shownSource(capture.source), state: { kind: "accepted", standard, width, height } };
    }
    case "rejected": {
      const source = shownSource(capture.source);
      const isPhone = capture.source?.kind === "camera" && cameraOf(capture.source.stream).id === PHONE.id;
      return {
        source,
        state: { kind: "rejected", ...describeProblem(capture.problem, isPhone ? "phone" : source.kind) },
      };
    }
  }
}
