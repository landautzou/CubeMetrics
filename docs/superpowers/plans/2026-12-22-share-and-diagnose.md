# Reliable reads, a public link, and a setup anyone can use

**What changes for the owner:** a failed solve says why and keeps what is needed to fix it. The reader keeps up, so the analysis arrives within seconds. The solve window gets Hide video and Hide cube buttons instead of Bigger cube, a reconstruction under the scramble, select-all text boxes, and a black-bodied cube that turns smoothly. The app lives at `https://landautzou.github.io/CubeMetrics/`, works for anyone with a webcam, and checks where the camera is.

**Evidence so far (2026-12-22):**

- Of 7 solves, 4 failed (1, 3, 5, 6) and 3 saved a full analysis (2, 4, 7). None of the failed solves kept a video, and nothing of a failed solve is stored, so the failures cannot be replayed.
- Solve 7's saved video, played through the live app 3 times in Brave, saved full each time (8 steps). The reader fell far behind. Only 64% of camera frames reached the reader, the live cube showed 31-35 of ~90 moves at the stop, and stop to saved took 8.5, 19.1 and 19.6 s.
- Offline readings of the compressed saved videos are worse than live ones. Solve 4 fits its scramble; solve 7 fits none.

## Order and dependencies

| Id  | Change                                                           | Waits for | Files                                                                               |
| --- | ---------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------- |
| D1  | A failed analysis is saved with its reason, numbers and readings | none      | src/analysis, src/storage, src/viz/Analysis.tsx, src/app                            |
| D2  | Find where frames are lost; keep the reader current              | D1        | src/reading, src/platform/analysis.ts, src/analysis/session.ts                      |
| U1  | Hide video / Hide cube; reconstruction field; select-all         | none      | src/viz/SolvePopup.tsx, src/viz/Analysis.tsx, src/app/app.css                       |
| U2  | Black-bodied cube; smooth turning in replay and live             | U1        | src/platform/browser.ts, src/cube/view.ts, src/viz/Cube3D.tsx, src/viz/Analysis.tsx |
| P1  | GitHub Pages deploy; models served from the site; default habits | none      | .github/workflows, vite.config.ts, src/app/useAnalysis.ts, src/platform/analysis.ts |
| P2  | Camera check and hold calibration in setup                       | P1, D2    | src/app, src/viz, src/tracking/naming.ts                                            |
| S0  | Delete unused files the owner confirms                           | none      | clips/ (not in git)                                                                 |

All land as commits on branch `share-and-diagnose`, one PR stacked on #6.

## D1: failures that explain themselves

- [ ] Data: `AnalysisRecord.outcome` gains `"failed"` with `reason: string`, and every record gains `read: { expected: number; read: number; seen: number; longestGapMs: number; lagAtStop: number } | null`. A failed solve's readings (numbers only, about 0.8 MB) are kept in OPFS beside the video slot and can be downloaded from the window.
- [ ] Result: the solve window of a failed solve says the reason and, for example, "the camera gave 61% of frames; the cube was seen in 88% of them; the reader was 7.5 s behind at the stop".
- [ ] Unit: session tests for a failed save; storage parse tests for old records (no `read`).
- [ ] Live: a rig run with the scramble wrong saves a failed record with its numbers.

## D2: the reader keeps up

- [ ] First, measure where frames go missing on the solve 7 rig: frames from the camera track, frames handed to the worker, frames read. Rule out the fake camera's disk read as the cause (part F's run saw 94-97% of frames).
- [ ] Change, if the reader is the bottleneck: when more than one batch waits, read every second frame until it catches up (30 fps clips read with 0 turn errors before).
- [ ] Perf: lag at the stop under 30 frames; stop to saved under 3 s with the game closed, and recorded with it open. Baseline is today's 450 frames and 8.5-19.6 s.
- [ ] Accuracy: slices clip still 0 turn errors; solve 7 still full with 8 steps.

## U1: the solve window

- [ ] Hide video and Hide cube buttons replace Bigger cube; each hides one, and the remaining one keeps its normal size.
- [ ] A Reconstruction row under Scramble holds the full move list as text.
- [ ] Clicking the Scramble, Reconstruction or Date box selects all of its text.
- [ ] Unit: Analysis and SolvePopup tests. Live: Brave screenshots.

## U2: a cube that looks and moves like the real one

- [ ] Prototype first: cubing.js options for a black body with gaps between stickers; compare 2 looks in screenshots.
- [ ] Replay: set the whole solve once and drive the player's timestamp from the video time, so each move turns at its real speed and the cube is mid-turn when the hand is. Live: queue the moves read and animate them one after another without jumps.
- [ ] Unit: Cube3D tests on the calls. Live: a screen recording of replay at 1x shows no jumps.

## P1: a public link

- [ ] A Pages workflow builds `main` with base `/CubeMetrics/` and deploys it. The cubevision detector (Apache-2.0, notice kept) and the trained reader come from a GitHub release into the site at build time. No model is committed.
- [ ] With no files picked, the app uses the site's models and a default habits file; the J Perm list stays an optional pick, since it is J Perm's work.
- [ ] Live: the deployed URL loads, times the reader in Brave, and reads the slices rig.

## P2: setup anyone can follow

- [ ] A camera check in setup: frame rate, resolution, the cube found, how big and how centred it is, and how sure the reader is of the stickers, each with a plain fix ("move the camera closer", "add light").
- [ ] Hold calibration: "hold the cube white on top, green facing the camera, for 2 seconds" sets the camera matrix that naming needs, instead of the owner's `camera-60.json`.
- [ ] Live: the check on the rig passes; with the fake camera's default pattern (no cube) it says the cube is not found.

## S0: storage

- [ ] Delete only what the owner confirms. Candidates are listed in the reply, not here.
