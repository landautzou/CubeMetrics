# Spec: video capture for solve reconstruction (phase 1 of 3)

Status: phase 1 implemented, with the camera panel rebuilt to the chosen layout (right column above the net, status over the feed, camera on at load, upload from the ☰ menu); phases 2 and 3 are specified in [cube-tracking.md](cube-tracking.md) and not started.

## Goal

Reconstruct a solve on the page from video of the cube. Phase 1 gets the footage into the page: a live webcam feed or an uploaded video file, either one checked against a frame-rate standard of 30 or 60 fps. It also adds a per-frame hook that phases 2 and 3 will build on.

## Phases

1. **Capture (this spec).** Webcam or file shows in a camera panel. The panel measures the frame rate and rejects footage below 30 fps. Every decoded frame goes through one callback.
2. **Cube tracking.** Find the cube in each frame, map a 3×3 grid onto each visible face and read the sticker colours. Orientation is fixed: scramble with white on top and green in front, solve with the white cross on the bottom.
3. **Reconstruction.** Start from the scramble state, infer the moves from successive face states, and replay them on a 3D cube next to the timer. Showing how to reach the scramble state from solved is a separate, optional view.

## Phase 1 decisions

- **The standard is a frame rate, 30 or 60 fps, for both sources.** The request said "30 or 60 seconds" for uploads and then "that standard as well, 30 or 60 FPS" for live footage. It is read as fps for both, and there is no duration limit.
- **Measured, not declared.** The browser does not report a file's frame rate, and a webcam's nominal rate drops in low light. The panel times the first 30 decoded frames and takes the median interval. A file is timed by media time and the camera by capture time. A webcam found too slow keeps being timed and is taken as soon as 30 frames in a row pass, because the page may have opened while the computer was busy.
- **Classification.** A measured rate of 57 fps or more counts as 60 fps footage. From 28.5 fps up it counts as 30 fps footage. That tolerance admits phone video at 29.97 and 59.94. Below 28.5 fps the footage is rejected with a message that names the measured rate.
- **One frame path for both sources.** A `<video>` element plays either the camera stream or the file. `requestVideoFrameCallback` reports each frame, and phase 2 will read pixels from the same callback. If phase 2 needs every frame of a file, it can slow playback down or decode with WebCodecs. That is not built now.
- **Placement.** The camera panel sits in the right column directly above the scramble net, 26rem wide at 16:9. The time keeps the centre column, big and centred. Its labels are drawn over the feed. At the top left is the source, the camera icon with "Webcam" or the film icon with the file's name, cut short if it is long. Under it is the status ("Starting camera…", "Measuring frame rate · n/30" with a thin progress bar along the bottom, a green dot with "60 fps · 1280×720", or a red dot with a short title). Recalibrate is at the top right while the source is the webcam. On rejection a dark scrim shows the full warning. The timer keeps working while the camera is on, and Space still starts and stops it.
- **On at load.** The webcam turns on when the page loads. ☰ → Camera → "Camera is on" stops it and "Camera is off" starts it again. The choice is saved as the `camera` setting, which the OPTION dialog does not show, so a camera turned off stays off after a reload.
- **Upload from the menu.** The ☰ menu's "Upload video" opens a file picker. The chosen file replaces the webcam as the source and stops it; turning the camera on returns to the webcam.
- **Rejections are typed.** A rejection records its problem (too slow at a measured rate, camera denied, or no camera), and one function words it as a short title and a full warning. A slow webcam's warning also asks for more light.
- **Icons.** The camera (`\ue90f`) and film (`\ue913`) icons come from IcoMoon Free (CC BY 4.0), in a second icon font, `iconfont-cam`, beside csTimer's iconfont.
- **No recording yet.** Live footage is shown and measured but not saved.
- **Camera request.** 1280×720 at 60 fps ideal. The browser falls back to whatever the camera offers, and the measured rate decides.
