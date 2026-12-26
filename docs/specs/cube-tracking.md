# Spec: cube tracking and live reconstruction (phases 2 and 3)

Status: approved on 2026-12-18, with two changes by the owner: wide and slice moves keep their names, and a video's scramble is pasted in. Nothing here is built in the app. An experiment on the owner's clips has been run (see Milestones). Builds on [video-capture.md](video-capture.md) (phase 1) and [video-storage.md](video-storage.md). The evidence is in [../research/cube-tracking.md](../research/cube-tracking.md).

## Problem statement

The owner wants an ordinary cube to behave like a smart cube. One stationary camera on top of the monitor watches the solve, and the app works out every face turn and whole-cube rotation. A 3D cube on the page follows along, and the moves are kept with the solve.

This needs phase 2 (reading the cube) and phase 3 (working out and showing the moves) together, because the search that finds the moves is also what corrects misread stickers. This spec covers both.

## Goals

- Recover the moves of a solve from a video file, then from the live webcam.
- Show the reconstruction on a 3D cube, live during a solve.
- Save the moves and their times in the solve's analysis record.
- Say plainly when the app is unsure or has lost track.

## Non-goals

- More than one camera, or a Bluetooth cube in normal use.
- Phase splits (cross, F2L, OLL, PLL) and turn statistics. They come later, from the saved moves.
- Puzzles other than 3x3.

**What would make this a failure even if it runs:** showing a wrong solve as if it were right. An honest "lost track here" is better than a confident wrong answer.

## Approaches

|         | A. Read stickers, then search legal moves (chosen)                                                              | B. Train a network to name the moves directly          | C. Find the cube by edges and colours, no training                           |
| ------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ | ---------------------------------------------------------------------------- |
| How     | A model reads sticker colours as probabilities. A search from the known scramble finds the legal moves that fit | Video in, moves out                                    | Classic image processing, then the same search                               |
| For     | Every project with results on real video works this way. Uses the scramble and the solved end                   | Simplest to run                                        | No training data                                                             |
| Against | Needs a good reader                                                                                             | Only shown on 3 to 6 moves; needs many labelled solves | Fingers and blur break it: one project found the cube in 17 to 46% of frames |

A is recommended because it is the only one with evidence on full solves, and because the app already knows every scramble.

## How it works

```
video file -> every frame, in order ---+
webcam     -> newest frames -----------+-> worker: find cube, read stickers -> reading
                                                                                 |
scramble, solve start and stop ---------------------> search over legal moves <--+
                                                          |
                             live: best guess so far -----+----> 3D cube, status
                             after the solve: second pass -----> final moves, saved
```

1. **Read.** For each frame, a model finds the cube and gives each visible sticker a probability for each of the six colours or "hidden". Colours are never rounded to a single answer at this stage.
2. **Search.** The search starts from the scramble and keeps many possible cube states and orientations alive. Each frame makes some more likely. Only legal moves are considered, so a misread sticker is usually outvoted.
3. **Show.** During the solve, the best guess drives the 3D cube. Recent moves may be revised.
4. **Finish.** When the timer stops, a second pass also works backwards from solved. Its answer replaces the live one and is saved.

## Decisions

### Order of work

- **Files first, then live.** Files can be rerun after each change, and every frame can be processed. Live reuses the same search.

### Moves

- **Moves are recorded as they were made.** Face turns, wide moves (`r`), slice moves (`M`) and rotations (`x`, `y`, `z`) each keep their own name. (Owner's decision.)
- **This takes two steps, because `r` and `L x` leave the cube in the same state.** The search first finds which faces turned, naming each face by its centre colour, so whole-cube rotations do not matter to it. A second step follows how the cube is held and gives each turn its name. If the centres moved during the turn, it was a wide or slice move. If they moved before or after it, it was a face turn and a rotation.
- **A name that is not clear is marked unsure.** It never changes the cube's state.
- **Moves are written from the solver's side,** with white on top and green in front at the start, not from the camera's side.
- **`MoveEvent.at` is milliseconds since the solve started.** Nothing defines it today.

### Start and end

- **The scramble is required.** A clip attached to a solve uses that solve's scramble. A video opened from the ☰ menu shows a box to paste one into, and without it the video only plays. Curly apostrophes and extra spaces are accepted; anything that is not a 3x3 move is refused with the part that is wrong.
- **White on top and green in front is the expected start, not an assumption the search depends on.** It considers all 24 orientations at the start and weights the expected one.
- **The cube always ends solved.** (Owner's decision.) The search works from both ends, the scramble and the solved cube. If no set of moves joins the two and fits the video, the app says it could not reconstruct the solve. It never shows a forced answer.

### Reading the cube

- **Start with cubevision's models** (Apache-2.0, about 25 MB), unchanged, on files. They read 84 to 87% of stickers on public clips, which is just short of the 90% the simulation asks for, and cubevision's own search failed on all 4 of its real videos. So the first milestone is a test, not a formality.
- **Look for the cube in tiles, then follow it.** Shrinking the whole 1920-wide frame lost the cube in 62 to 82% of frames of the owner's clips. Searching 720-pixel tiles and then following the last position found it in all but one frame.
- **Then train one smaller model** for live use, aiming for 15 ms per frame or less on the NVIDIA GPU. It also predicts which layer is turning and which way, because that helps more than anything else in simulation.
- **Training data:** rendered cubes, the public cubed-data-v1 clips, and the owner's clips.
- **No code from magic-stew (no licence) or cubed-core (AGPL).** Their published ideas and results are used as references.

### Getting frames

- **Files** are decoded in a worker with WebCodecs and Mediabunny, which delivered every frame in testing. The `<video>` element did not.
- **The webcam** goes to the worker through `MediaStreamTrackProcessor`. While 16 frames or more are waiting, the reader takes up to 72 at once and looks once at each instead of three times. Only when more than 96 wait does it leave out every second frame of a 60 fps camera. The search uses timestamps, never frame counts.
- The existing frame callback stays for display and the 30 / 60 fps check.
- **New dependencies:** `mediabunny` (MPL-2.0) and `onnxruntime-web` (MIT).

### What the person sees

- **The scramble's picture stays below the feed during a solve,** and changes to the next scramble as soon as the solve ends. Until 2026-12-23 a live 3D cube took its place; the owner found it distracting, so it was removed.
- **"Clear the screen while timing" hides it during a solve,** like the rest of that column. It is on by default.
- **Four states, in words as well as colour:**
  - _Tracking:_ moves play as they are found.
  - _Unsure:_ the latest moves are marked as provisional.
  - _Lost:_ the cube stops at the last state it was sure of and says so.
  - _Done:_ "Full reconstruction" or "Partial, up to 12.4 s". A partial result is kept and is never shown as full.
- **For a file,** progress shows while it is analysed, then the video and the cube replay together.
- **Timing never waits for tracking.** If tracking fails, is slow or is unavailable, the timer behaves as it does today.

### Where the code goes

- `src/cube/` grows from scramble-to-stickers into a cube that can apply moves, slices and rotations one at a time. `scrambleToFacelets` keeps its strict input.
- `src/tracking/` is a new pure domain folder: the reading type, the camera's view of the cube, and the search. It needs no browser, so it can be tested on recorded readings. It is added to the layering rule and the README.
- `src/platform/` holds the frame sources, the worker, the model and the 3D cube loader. cubing.js's `TwistyPlayer` draws the cube, loaded by `import()` in `browser.ts` as the lint rule requires, behind our own small interface.
- `src/app/useTracking.ts` connects the timer, the scramble and the worker. `src/viz/` draws the cube panel and the status.
- The search sends updates as "keep the first N moves, then add these", so a correction is an ordinary update.

### Storage

- The analysis record gains a version number. `MoveEvent` gains an optional confidence. Old records read as version 1, and no IndexedDB upgrade is needed.
- `SolveStore` gains `saveAnalysis`, because nothing can write an analysis after its solve is added. It must not bring back a deleted solve.
- Records are checked when read. A bad move list is dropped and the solve is kept.
- **The moves are always kept. The video still is not, unless the person presses Save.** Readings are held in memory only until the second pass ends.

## Milestones

Each one ends with a go or stop test. The thresholds are judgement calls from the research, not proven requirements.

|                                 | What                                                                                                | Go if                                                                                                               | If not                                                             |
| ------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| **1. Can we read this camera?** | Run cubevision on the owner's clips. No app changes                                                 | At least 85% of visible stickers right, and two faces readable in 80% of frames between turns                       | Fix light and camera angle first. Then train a reader              |
| **2. Can we find the moves?**   | The cube model and the search, tested on simulated and recorded readings, then on the owner's clips | One setting for all three clips: both solves exact and the routine at 5% move errors or fewer; names 90% right      | Add the layer cue from milestone 4 before going on                 |
| **3. Files in the app**         | Attach a clip, see it analysed, watch it replay, moves saved                                        | The held-out normal-speed solve recovered exactly or marked partial at the right place                              | Ship with partial results and keep improving the reader            |
| **4. Live**                     | The smaller model, the webcam route, the live cube                                                  | Moves shown within 0.5 s for 95% of moves; timing unaffected; final answer no worse than the same solve from a file | Keep live as provisional, or show only the result after each solve |

Milestones 1 and 2 decide whether the rest is worth building, and neither touches the app's screens.

### Results so far (2026-12-18, an experiment outside the app)

- **Milestone 1 missed its mark.** On the owner's clips, 78 to 83% of visible stickers were right between turns (the mark was 85%), and two faces were readable in 61 to 71% of those frames (the mark was 80%).
- **The search worked anyway.** Using those readings, the scramble and the solved ending, it recovered every face turn of both solves: 82 of 82 and 67 of 67. The final run was exact under all six settings tried. Earlier runs were not always: settings that trusted each frame less failed to join the two halves, and one wider search got a stretch of the first solve wrong. So the marks for milestone 1 were stricter than needed, and the plan goes on to milestone 2 without training a reader.
- **Live will be harder.** Without the solved ending, one solve was still exact and the other went wrong after 29 of 67 turns in most settings.
- **The routine clip is not solved (2026-12-19, in the app's code).** Its face turns still come out with 20 errors; the best of the settings tried leaves 6. It waits for the new 60 fps clip.
- **Names (2026-12-19, in the app's code): 164 of 177 moves (93%) named as the checked lists give them.** Rotations 10 of 12 and both wide moves (with J Perm's list as a hint) are right; the 4 slices are not, because the routine's face turns are wrong. The camera viewpoint has to be learned from a clip whose moves are known.
- **Reading each frame three times, slightly tilted, helps.** It made the first solve exact in 6 of 12 settings instead of none when the search was kept small.
- **Both solves have now been used for tuning.** Milestone 3 needs one new clip that has not.
- **The new camera passes milestones 1 and 2 (2026-12-20).** At 60 fps from the side: 90 to 95% of stickers right, two faces readable in 73 to 94% of frames, the routine's 90 face turns all right and all 17 new solves recovered in full. Trained on 15 of them, the reader makes 30 to 45% fewer errors on three solves it never saw.

## Test clips

They go in `clips/`, which git ignores. Each has a text file of the same name with its scramble and, if known, its moves.

1. **Scramble, slowly.** Start solved, white on top, green in front. Hold still for 3 seconds, then apply a scramble from the app at about one turn per second. The scramble is the answer key, so there is nothing to write down except the scramble itself.
2. **Scramble, at normal speed.** The same, with a new scramble.
3. **Rotations.** From solved: `x x' y y' z z'`, with a pause between each. Scrambles contain none.
4. **A slow solve** and **a normal solve**, each with its scramble. One solve is held back as the test and never used for tuning.

For all of them:

- Use bright, even light from behind or beside the camera. The window behind the solver works against the webcam's exposure.
- Keep both hands and the cube in view, 40 to 50 cm from the camera.
- Keep Low Light Compensation off.
- Check that the clip averages about 30 fps.

## Testing

- **In the normal test run:** every move against cubing.js; the search on simulated readings with noise, hidden faces, gaps and corrections; a video cut short, which must not be reported as solved; record checks and all three stores; the screen states with a fake tracker.
- **Recorded readings:** the model's output on the test clips is saved once as small files, so the search can be tested on real data without video or a GPU. The clips stay out of git.
- **On real clips, by script:** stickers right, move errors, time errors, share of solves exactly right, live delay. Results are reported per clip, because there are few.
- **In a real browser:** frame delivery, model speed and the 3D cube, in the production build.

## Risks

- **The owner's footage may be harder than the public clips.** The cube is smaller, there is a bright window in frame, and the turning speed is unknown. Milestone 1 measures this first.
- **The front and bottom are never seen.** If fingers cover the few stickers that an F or D turn moves, the turn is found late. Moving the camera to one side until a third face shows is the cheapest improvement.
- **Edge uses the slower Intel GPU by default,** and there the live budget is not reliably met. The app should show which GPU is in use. The Windows graphics setting for Edge has to be tested.
- **Recording and tracking at once.** Starting the recorder caused a gap of about 0.2 s in testing, right at the start of the solve. It may need to start earlier.
- **Share-alike data.** cubed-data-v1 is CC BY-SA. That is fine for personal use, and needs another look if the app or a model trained on it is ever published.

## Owner's answers to the calls made while drafting

1. Wide and slice moves keep their own names. This replaces the draft's "face turn plus a rotation".
2. The 3D cube replaces the net during a solve and shows the solver's side. Approved, then withdrawn on 2026-12-23: the scramble's picture stays.
3. "Hide all" hides the picture. Approved. Since 2026-12-23 the setting is "Clear the screen while timing" and is on by default.
4. A video opened from the menu has a box to paste its scramble into.
5. Partial reconstructions are kept and labelled. Approved.
6. Two new dependencies, and about 25 MB of model files for the file version. Approved.
