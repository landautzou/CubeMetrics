# Start and stop the timer with your hands on camera

**Goal:** rest both hands on the desk and the timer gets ready. Lift either hand and it starts. Put both back down and it stops. The spacebar keeps working.

**Smallest change that does this:** `step()` in `src/timer/timer.ts` already runs on `down` and `up` events that carry their own time. The camera becomes a second sender of those events. The timer's rules, inspection, hold time and colours do not change.

**Status:** H1's rules and the ending check (E1) are built on the branch `hand-start`. Nothing sends hand sightings to the timer yet. H0 needs a new recording from the owner.

## Order and dependencies

| Id  | Change                                              | Waits for  | Files                                                                                                                                                    |
| --- | --------------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H0  | Recording, and a test of how to recognise a hand    | none       | scratch only, recording in `clips/` (not in git)                                                                                                         |
| H1  | Rules that turn hand sightings into `down` and `up` | none       | new `src/hands/switch.ts` and its test                                                                                                                   |
| H2  | See whether a hand is on each pad in every frame    | H0         | new `src/hands/pads.ts` and its test, `src/platform/browser.ts`, `src/platform/analysis.ts`                                                              |
| H3  | Setup window: place two pads and learn them         | H2         | new `src/viz/HandSetup.tsx` and its test, `src/viz/Topbar.tsx`, `src/settings/settings.ts`, `src/app/savedData.ts`, `src/app/App.tsx`, `src/app/app.css` |
| H4  | Connect the hands to the timer                      | H1, H2, H3 | new `src/app/useHands.ts`, `src/app/App.tsx`, `src/app/App.test.tsx`                                                                                     |

E1, the +2 and DNF check, is described under its own heading. It works with the spacebar and does not wait for the hands.

H0 and H1 are independent and branch from `main`. H2, H3 and H4 are stacked in that order. H3 and H4 wait for the owner's review before merge because they change how the app is used.

Work in a separate git worktree. Other sessions are editing `src/app/App.test.tsx` and `src/app/app.css` in the shared folder now, so land their work before H3.

## What was measured on 2026-12-23

- **The desk is barely in view.** The two project recordings left in Camera Roll (96 s and 22 s, 2560x1440 at 60 fps) show a thin strip of desk along the bottom edge. The solver's forearm covers much of its right side. The camera probably has to tilt down.
- **There is no example of the gesture.** Neither recording shows hands resting on the desk. The other solve recordings were deleted after training. An earlier suggestion to test on saved solve videos therefore does not work.
- **A pixel check looks possible, but is unproven.** The rule "both desk patches changed and still for 150 ms" fired once in each recording. Both times were in the last second, when an arm reached across to stop the recording. It never fired during the turning. The right patch was often covered by the forearm, so this is weak evidence.
- **Checking two patches is cheap.** Copying two patches of about 200x65 pixels out of each 1280x720 frame took 0.3 ms at the median, 0.9 ms at the 99th percentile and 1.5 ms at worst (600 frames, one run, headless Edge, fake camera). It has not been timed on the real camera with the cube reader running.

## Design

### Data

```ts
type PadSight = "hand" | "clear" | "unsure";
interface HandSight {
  at: number;
  left: PadSight;
  right: PadSight;
}

type HandState =
  { phase: "away" } | { phase: "landing"; since: number } | { phase: "resting" } | { phase: "lifting"; since: number };
```

`switch.ts` is a pure function from a state and a `HandSight` to a state and an optional `down` or `up` event. `lifting` exists only after `resting`, so a lift without a rest cannot be expressed.

### Rules

- **Down:** both pads show a still hand for 100 ms. The event carries the time of the first of those frames.
- **Up:** either pad stops showing the hand for 2 frames. The event carries the time of the first of those frames.
- **Unsure:** never causes an event by itself.
- **Hold time:** stays in the timer, using the existing `holdTime` setting.

The clock may run up to 100 ms past the stop on screen before it settles on the saved time. The saved time does not include the wait.

### Time

Use the camera's frame time for both ends, not the time the code ran. Convert it to the app's clock with the smallest gap seen between capture and arrival, as `src/analysis/session.ts` does. The camera's fixed delay then cancels when hands do both the start and the stop. It does not cancel when hands start the solve and a key stops it.

At 60 fps each end can be off by up to one frame (17 ms). At 30 fps it is 33 ms.

### Choosing how to recognise a hand

1. **Learned pads (try first).** Setup stores how each pad looks clear and with a hand on it. Each frame is compared with both. It adds no download and no graphics card work.
2. **MediaPipe Hand Landmarker (only if 1 fails).** `@mediapipe/tasks-vision` 1.5.0 is Apache-2.0 and finds 21 points on a hand. It adds a download and competes with the cube reader for the graphics card. Its speed here has not been measured.

## H0: recording and recogniser test

**Owner's part**

- [ ] Tilt the camera down until both flat hands on the desk and the cube at solving height are all in the picture.
- [ ] Run **Check camera** again, because the learned cube position changes with the camera.
- [ ] Record one video with the Windows Camera app, about 6 minutes, in this order:
  1. The empty desk for 5 seconds.
  2. Both hands down for 1 second, then lift. Repeat 20 times, some of them fast.
  3. Five full solves, each started and stopped with the hands.
  4. Two minutes of scrambling, typing and using the mouse.
  5. The empty desk again, with the room light changed.

**Build (throwaway, in the scratch folder)**

- [ ] Step through the frames and write down the true first frame of every lift and landing.
- [ ] Run learned pads against those labels. Learn from the first 5 touches and score on everything after them.
- [ ] Run MediaPipe on the same frames only if learned pads miss a number below.

**Pass, on the scored part**

- [ ] Every lift and landing is found: 15 test touches and 5 solves.
- [ ] Every edge is within 2 frames of its label.
- [ ] No stop fires during the 5 solves.
- [ ] No more than 1 start fires in the 2 minutes of ordinary use.

**If neither recogniser passes, stop here.** The fallback is a two-key start, one key for each hand, which needs no camera.

## H1: the rules

- [x] Build `src/hands/switch.ts` test first.
- [x] Unit: a touch and lift gives one `down` and one `up` with the first frame's times. A one-frame flicker gives nothing. One hand alone gives no `down`. `unsure` gives nothing. A gap in the frames gives no `up`.
- [ ] Live: replay H0's labelled sightings through it and the real `step()`. All 5 solves give one time each, within 34 ms of the labelled time.
- [ ] Perf: no box. It does a few comparisons per frame.

The live check waits for H0. The code does not.

## E1: +2 or DNF after the stop

Built on 2026-12-23. When the timer stops, the app compares the cube on camera with solved, with every state one turn from solved, and with the state the tracked turns lead to.

- **One turn from solved, half turns included:** the solve becomes a +2.
- **More than one turn:** the solve becomes a DNF.
- **Unsure:** the time is left alone, and one line says "Couldn't tell if this was solved". The check is unsure when the picture is unclear, or when the picture and the tracked turns disagree.
- A notice says what changed. The owner can change the penalty back in the solve's window. A penalty the owner has already changed is never overwritten.
- A solve that already has a +2 from inspection keeps one +2, because the app cannot store a +4. The notice says so.

The rule is `judgeEnding` in `src/tracking/ending.ts`. It uses frames from 50 ms before the stop to 300 ms after it.

**Measured on the 17 recorded solves, with the real turn tracking.** Each solve was scored as solved, as a +2 and as a DNF. The last two were made by relabelling the sticker colours in the readings, so no real +2 or DNF has been filmed.

| Stop after the last turn | Solved           | +2                   | DNF                  |
| ------------------------ | ---------------- | -------------------- | -------------------- |
| 50 ms                    | 17 of 17 correct | 14 correct, 3 unsure | 14 correct, 3 unsure |
| 150 ms                   | 17 of 17 correct | 17 of 17 correct     | 17 of 17 correct     |
| 400 ms                   | 17 of 17 correct | 17 of 17 correct     | 17 of 17 correct     |

These solves were also used to train the cube reader, so new solves may do worse.

**Measured on eight filmed endings (2026-12-23, Windows Camera app).** The stop is the frame where the hand reaches the spacebar. Two solved cubes read as solved, three +2s as +2, and a stop after F2L as a DNF. Two DNFs stay unsure: one where the tracked turns were lost, and one stopped halfway through a middle-slice turn.

The picture had to favour an ending by 1.5 a frame. Real +2s favour theirs by only 1.0 to 5, so a +2 now needs 0.75 when the tracked turns end on the same state. On 17 solved cubes at 404 stop times, no state one turn from solved came closer than 3.4 behind solved. A DNF still needs 1.5. The new figure was chosen after seeing filmed solves 3 and 5.

- [ ] Live: film 3 solves stopped one turn short and 3 stopped several turns short. Each gets the right penalty or none.
- [ ] Live: 20 ordinary solves get no penalty.

## H2: seeing the pads

- [ ] Build the recogniser H0 chose in `src/hands/pads.ts`, as a pure function on small brightness arrays. Reading camera frames stays in `src/platform/`.
- [ ] Move `watchFrames` from `AnalysisPlatform` to `Platform`. Hand start must work without the cube models or a graphics card. Update its callers in the same change.
- [ ] Handle the real pixel format. The fake camera gave NV12. An unknown format turns hand start off with a notice.
- [ ] Unit: clear, hand, half-covered and dimmed pads from small arrays made from H0. No pictures go in git.
- [ ] Live: play H0's recording as Edge's fake camera. The sightings match the offline run on at least 99% of frames.
- [ ] Perf: measure frames lost with the cube reader running, first on `main`, then with this change. Fail if it loses over 1 percentage point more frames, or if a frame's check takes over 2 ms at the 99th percentile. If it fails, move the check to a worker.

## H3: setup

- [ ] Add **Hand start** to the ☰ menu. Its window shows the whole camera picture, because the panel crops the sides.
- [ ] Let the owner drag two pads into place. Then ask for hands off for 2 seconds and hands on for 2 seconds.
- [ ] Refuse to save when the two looks are too alike, and say what to change.
- [ ] Add a **Start with hands** setting, off by default. It can be turned on only after the pads are learned.
- [ ] Unit: saving, loading, damaged saved data, and the refusal.
- [ ] Live: do the whole setup in Edge on H0's recording, with screenshots at 1280 and 1920 wide.
- [ ] Perf: closing the window leaves no extra camera reader running.
- [ ] Owner reviews the window.

## H4: hands start the timer

- [ ] `useHands` sends `down` and `up` to the same `dispatch` the spacebar uses.
- [ ] Ignore hands while a window, the menu or a text box is open, or while the page is hidden. A solve in progress can always be stopped.
- [ ] Require the hands to leave the pads after a stop before they can get the timer ready again.
- [ ] When the camera closes, slows down or moves, show a notice and leave the spacebar in charge.
- [ ] Unit, through `App`: start and stop by hand, start by hand and stop by key, inspection off, down and up, a menu open, and the camera lost during a solve.
- [ ] Live, comparison first: in a test build the hands only write to a log while the spacebar runs 50 real solves. No false stop is allowed. Report the count of false starts.
- [ ] Live, real use: 10 solves by hand on the real camera. Label the true lift and landing from video. Every time is within 34 ms.
- [ ] Analysis: those 10 solves still get their move lists.
- [ ] Perf: time from the end of a solve to its saved analysis, against `main` on the same machine with games closed. Fail if the median is over 0.3 s slower.
- [ ] Owner reviews before merge.

## Risks

- **A false stop ruins a solve.** Five solves cannot show it is rare, which is why H4 has the 50-solve comparison. Zero false stops in 50 still allows a true rate of about 6%.
- **Resting your hands may start a solve.** A real Stackmat has the same trait, but it is not next to your keyboard. Pad placement and the ready colour are the defences. If H0 shows more than 1 false start, add a requirement that the cube is lying still in view.
- **Recording may hide the lift.** Video recording starts when the timer gets ready, and camera gaps of up to 93 ms were measured around that moment on 2026-12-22. A lift inside a gap is timed late. H4's timing check covers it. The first fix to try is a longer hold time.
- **Tilting the camera may hurt cube reading.** Run **Check camera** and one analysed solve before recording the rest of H0.
- **Changed light or a bumped camera makes the learned looks wrong.** The empty desk look can be refreshed while the pads are clear. The hand look needs setup again.

## Not in this plan

- Hand start on a phone, or in Firefox or Safari. `MediaStreamTrackProcessor` is needed, and the app already relies on it in Edge and Brave.
- A drawn Stackmat on screen.
- Competition-grade timing. A camera at 60 fps cannot match a touch pad.
