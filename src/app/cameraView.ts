import { FRAMES_TO_MEASURE } from "../video/frameRate";
import type { CameraView } from "../viz/CameraPanel";
import type { Capture, CaptureProblem, CaptureSource } from "./useCapture";

function describeProblem(problem: CaptureProblem, source: CaptureSource["kind"]): { title: string; text: string } {
  switch (problem.kind) {
    case "slow": {
      const fps = problem.fps.toFixed(1);
      const measured = `Measured ${fps} fps; reconstruction needs 30 or 60 fps footage.`;
      return {
        title: `${fps} fps · too slow`,
        text: source === "camera" ? `${measured} Low light lowers a webcam's frame rate, so add light.` : measured,
      };
    }
    case "denied":
      return {
        title: "Camera blocked",
        text: "Camera access was denied. Allow the camera for this page, then turn it on from the ☰ menu.",
      };
    case "unavailable":
      return {
        title: "No camera",
        text: "No camera could be opened. Check that one is connected and not in use by another program, or upload a video from the ☰ menu.",
      };
  }
}

function shownSource(source: CaptureSource | null): CameraView["source"] {
  return source?.kind === "file" ? { kind: "file", name: source.name } : { kind: "camera" };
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
      return { source, state: { kind: "rejected", ...describeProblem(capture.problem, source.kind) } };
    }
  }
}
