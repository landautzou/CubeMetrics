# Spec: video capture for solve reconstruction (phase 1 of 3)

Status: phase 1 implemented; phases 2 and 3 not started.

## Goal

Reconstruct a solve on the page from video of the cube. Phase 1 gets the footage into the page: a live webcam feed or an uploaded video file, either one checked against a frame-rate standard of 30 or 60 fps. It also adds a per-frame hook that phases 2 and 3 will build on.

## Phases

1. **Capture (this spec).** Webcam or file shows in a camera panel. The panel measures the frame rate and rejects footage below 30 fps. Every decoded frame goes through one callback.
2. **Cube tracking.** Find the cube in each frame, map a 3×3 grid onto each visible face and read the sticker colours. Orientation is fixed: scramble with white on top and green in front, solve with the white cross on the bottom.
3. **Reconstruction.** Start from the scramble state, infer the moves from successive face states, and replay them on a 3D cube next to the timer. Showing how to reach the scramble state from solved is a separate, optional view.

## Phase 1 decisions

- **The standard is a frame rate, 30 or 60 fps, for both sources.** The request said "30 or 60 seconds" for uploads and then "that standard as well, 30 or 60 FPS" for live footage. It is read as fps for both, and there is no duration limit.
- **Measured, not declared.** The browser does not report a file's frame rate, and a webcam's nominal rate drops in low light. The panel times the first 30 decoded frames and takes the median interval. A file is timed by media time and the camera by capture time.
- **Classification.** A measured rate of 57 fps or more counts as 60 fps footage. From 28.5 fps up it counts as 30 fps footage. That tolerance admits phone video at 29.97 and 59.94. Below 28.5 fps the footage is rejected with a message that names the measured rate.
- **One frame path for both sources.** A `<video>` element plays either the camera stream or the file. `requestVideoFrameCallback` reports each frame, and phase 2 will read pixels from the same callback. If phase 2 needs every frame of a file, it can slow playback down or decode with WebCodecs. That is not built now.
- **Placement.** The ☰ menu gets a Camera entry that toggles a camera panel in the centre column above the time. The timer keeps working while the panel is open. Space still starts and stops it even after a click inside the panel.
- **No recording yet.** Live footage is shown and measured but not saved.
- **Camera request.** 1280×720 at 60 fps ideal. The browser falls back to whatever the camera offers, and the measured rate decides.
