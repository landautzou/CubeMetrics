import type { CaptureProblem, CaptureSource } from "./useCapture";

export function describeProblem(
  problem: CaptureProblem,
  source: CaptureSource["kind"],
): { title: string; text: string } {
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
        text: "Camera access was denied. Allow the camera for this page, then choose Webcam again.",
      };
    case "unavailable":
      return {
        title: "No camera",
        text: "No camera could be opened. Check that one is connected and not in use by another program.",
      };
  }
}
