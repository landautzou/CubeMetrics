# Research: recovering a solve's moves from one camera

Status: research notes, not a decision. The decisions are in [../specs/cube-tracking.md](../specs/cube-tracking.md). Read and measured on 2026-12-18.

How to read the claims: **measured** was run on this machine, **sourced** has a link, **simulated** rests on assumed noise levels, and **inferred** is our reasoning.

## Question

Can one stationary camera on top of the monitor recover every face turn and whole-cube rotation of a solve, after the solve and live, at 30 fps?

## Short answer

- **After the solve: yes, it is realistic.** An existing browser tool recovered a full 75-turn solve exactly from 30 fps, 720p footage with our camera geometry (measured). It also got stuck on other clips.
- **Live: plausible, not demonstrated.** No source we found publishes live accuracy against a known move log.
- **On the owner's C920: it worked on both solves tried,** using the scramble and the solved ending (section 10). That is two solves, with settings chosen on the same clips.

## 1. What the camera sees

- A camera on the monitor faces the solver. It sees the top and the side facing **away** from the solver: white and blue at the start of a scramble, and mostly yellow and a side colour during the solve. (Checked by calculation, on the public clips and on the owner's clips.)
- The front and bottom are never readable. F and D turns still change three visible stickers each, so they can be worked out. With perfect readings a decoder recovered 100 of 100 simulated solves.
- Two tilts are bad: with the cube level with the camera, F turns cannot be seen; from directly overhead, D turns cannot be seen.
- `r` ends in the same position as `L x`, and `M` as `R L' x'`. Stickers in settled frames cannot tell them apart. Only the motion can.

## 2. Who has done this

| Project                                                                                 | Result on real video                                                                                                                                                                                                               | Licence                      |
| --------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| [cubed-core](https://github.com/KingBobJoeIV/cubed-core)                                | Last layer reached correctly in 4 of 24 complete solves, at about 120 fps and with the true end state supplied ([report](https://huggingface.co/datasets/cubed-core/cubed-data-v1/blob/main/benchmark/BENCHMARK_V0_RUN_REPORT.md)) | AGPL-3.0                     |
| [magic-stew](https://github.com/joongpa/magic-stew)                                     | See section 3                                                                                                                                                                                                                      | None stated                  |
| [cubevision](https://github.com/10FX/cubevision)                                        | 0 of 4 videos reached solved; 31 of 39 synthetic solves exact                                                                                                                                                                      | Apache-2.0, code and weights |
| [cube-solve-reconstruction](https://github.com/sixtyfour1016/cube-solve-reconstruction) | A code comment claims 99.2% of moves on "regular solves"; unaudited                                                                                                                                                                | AGPL-3.0                     |
| [pivot](https://github.com/Vasiniks/pivot)                                              | Wrong on all 3 real clips; near perfect on synthetic input                                                                                                                                                                         | MIT                          |

- Every project with results on real footage uses the same design: a trained model reads the stickers, colours stay as probabilities, and a search over legal cube states picks the moves.
- Predicting moves directly from pixels has only worked on a few moves or trimmed clips ([3 moves, 94%](https://github.com/felikemath/Rubik-s-Cube-Move-Detection); [6 moves, best F1 0.828](https://neurips.cc/virtual/2026/175108)).
- OpenAI's robot hand used three cameras, and its headline results took the face angles from an instrumented cube ([paper](https://arxiv.org/abs/1910.07113), section 7).
- Synthetic scores did not predict real ones (cubevision, pivot).

## 3. Test of an existing tool (measured)

magic-stew's prebuilt page ran in headless Edge with no internet access, on clips from [cubed-data-v1](https://huggingface.co/datasets/cubed-core/cubed-data-v1) (CC BY-SA 4.0). The smart cube's move log was the answer key. Counts are quarter turns.

| Clip   | Version                         | Turns | Result                                                  |
| ------ | ------------------------------- | ----- | ------------------------------------------------------- |
| 5dcaf0 | 30 fps, 720p                    | 75    | All 75 correct                                          |
| 5dcaf0 | plus blur; small cube; both     | 75    | All 75 correct in each of the three                     |
| 4a465b | 30 fps, 720p                    | 114   | First 106 correct; the video ends before the solve does |
| 4a465b | small cube; small cube and blur | 114   | First 106 correct in both                               |
| 4a465b | blur only                       | 114   | First 62 correct, then stuck                            |
| bef12b | 30 fps, 720p                    | 87    | First 53 correct, then stuck                            |
| 140952 | 30 fps, 720p                    | 54    | First 7 correct, then wrong                             |
| 140952 | original, about 120 fps         | 54    | First 2 correct, then wrong                             |

- "Small cube" matches the cube's size in the owner's clips, about 150 px across at 1080p. "Blur" averages four 120 fps frames, about a 1/30 s shutter.
- Limits: four clips, one solver, one cube, and the harder versions used only clips that had already worked. The tool stops after 20 seconds without progress, and other work was loading the machine, so some "stuck" results may be timeouts. Its author may have tuned it on this dataset.
- Reconstruction took about 2 to 4 times the length of the video on most clips.

## 4. Reading the stickers

- cubevision's reader got **84% and 87%** of visible stickers right on two public solves at about 2 turns per second (measured). Whole faces were right about half the time. Shrinking the cube to webcam size and adding blur changed nothing.
- Simple colour matching got 59% and 82%, so the colours should be learned.
- cubevision reports **that** a layer is turning, not **which** one. Section 5 shows why that matters.
- MediaPipe's hand tracker found no hand in at least half of the frames, and its [model card](<https://storage.googleapis.com/mediapipe-assets/Model%20Card%20Hand%20Tracking%20(Lite_Full)%20with%20Fairness%20Oct%202021.pdf>) puts hands holding objects out of scope.

## 5. How good the reading must be (simulated)

Share of 100 solves recovered exactly, at 30 fps and 5 turns per second. Roughly plus or minus 4 to 10 points.

| Stickers hidden / wrong | Colours only: live / after | Knowing which layer turns: live / after |
| ----------------------- | -------------------------- | --------------------------------------- |
| 20% / 10%               | 86 / 97                    | 98 / 100                                |
| 40% / 10%               | 57 / 86                    | 90 / 99                                 |
| 40% / 20%               | 32 / 62                    | 79 / 98                                 |
| 60% / 10%               | 31 / 61                    | 78 / 99                                 |

- The knowing-which-layer column assumes the layer and direction are right in 70% of turning frames. Nobody has shown that on a webcam.
- In a pessimistic mix of assumptions, recovery after the solve fell to 36% without the layer cue and 65% with a weaker one.
- The known scramble and the solved end help about equally: 57% and 61% alone, 86% together (40% hidden, 10% wrong, colours only).
- Forcing a solved ending on a DNF gives a wrong answer that looks right. Comparing it with a free ending caught 86 to 90% of solves stopped one turn short.
- Moving the camera about 40 degrees to one side helped most (57 / 86 to 83 / 97, colours only). Raising it did not help. The gain is probably flattered, because a hand covers that side.
- Decoding took 0.25 to 1.1 ms per frame in Python.

## 6. Speed in the browser (measured)

Headless Edge 159, ONNX Runtime Web, warm. Best-run median in milliseconds. At 30 fps the whole budget is 33 ms.

| Model                        | NVIDIA | Intel (Edge's default) |
| ---------------------------- | ------ | ---------------------- |
| YOLOX-nano detector, 256 px  | 10.6   | 20.4                   |
| RTMPose-t keypoints, 256x192 | 11.1   | 33                     |
| cubevision reader, 224 px    | 43     | 94                     |
| cubevision detector, 320 px  | 24     | 53                     |

- cubevision's two models take about 67 ms together on NVIDIA: fine for files, too slow live.
- Edge picked the Intel GPU even when asked for high performance. A command-line flag forced NVIDIA. The Windows graphics setting is untested.
- First inference took 1 to 9 seconds, so the model must be warmed up before a solve.

## 7. Getting frames to the tracker (measured)

| Route                                                                | Frames delivered                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------- |
| File: [Mediabunny](https://mediabunny.dev) and WebCodecs in a worker | 300 of 300, in order, also with 40 ms of work per frame |
| File: `<video>` with `requestVideoFrameCallback`                     | 241 of 300 idle, 179 under load                         |
| Webcam: `MediaStreamTrackProcessor` to a worker, page busy           | 152 in 5 s                                              |
| Webcam: `requestVideoFrameCallback`, page busy                       | 65 in 5 s                                               |

- Starting `MediaRecorder` caused a 200 to 230 ms gap in 2 of 3 runs.
- A clip's rotation tag is not applied by WebCodecs. The worker must apply it.
- These used synthetic clips and a fake camera.

## 8. Training data

- cubed-data-v1 has 35 solves with timed moves, scrambles and cube orientation, filmed facing the solver. It has no sticker labels, but the known state supplies them.
- Training only on rendered images can transfer, and adding real images helps ([BOP 2020](https://arxiv.org/pdf/2009.07378), Table 3: 57 to 69 rises to 73 to 82).
- A ResNet-18 heatmap model trained at about 150 images per second on the RTX 3000 Ada. 50,000 images for 20 epochs is about 1.9 hours before data loading.
- **A clip can label itself.** Film a scramble from the app being applied to a solved cube: the moves are known.
- A smart cube is worth considering only for recording training clips. cubing.js 0.66.1 supports only first-generation GAN cubes; [smartcube-web-bluetooth](https://github.com/poliva/smartcube-web-bluetooth) (MIT) covers newer ones.

## 9. Blur

Calculated for a C920 at 720p, 50 cm away, and a 100 ms turn: a 1/30 s shutter smears a sticker by 0.74 of its width, 1/60 s by 0.37, 1/250 s by 0.09. A 50 ms turn doubles each figure.

## 10. The owner's own clips (measured, 2026-12-18)

Three clips from the monitor-top C920: two timed solves (26.83 s and 18.01 s) and one routine of single turns, rotations and slices.

- **The owner's move lists had slips,** so they could not be used as an answer key as written. Corrected lists were found that end solved from the scramble and fit the video. The corrections are in `clips/*.checked.txt`. One list had a group of four turns in the wrong place; the search found that, and the frames at 28.1 to 28.5 s confirm it.
- **Finding the cube:** cubevision's detector on the whole frame found it in 18 to 38% of frames. With 720-pixel tiles, then following the last position: every frame but one.
- **Reading stickers between turns:** 83%, 81% and 78% right, allowing a face to be read turned; 76%, 69% and 67% without that allowance. Two faces readable in 61%, 61% and 71% of those frames. Errors were spread across all colours.
- **Finding the moves:** a small beam search (400 states, 18 face turns, faces named by centre colour, run forwards from the scramble and backwards from solved, then joined) recovered both solves exactly in all six settings of the final run. It is not yet robust: in earlier runs, two settings with low trust in each frame found no join for one or both solves, and one run with a 3,000-state beam returned a wrong stretch of the first solve that still ended solved. Forwards only: the first solve was exact in all six, the second in none of those six, though one run with a wider beam was exact.
- **The routine clip** was exact in one setting of four.
- **magic-stew** stalled on the full clips, because it gives up after 20 seconds without a move and the clips start with inspection. Trimmed, it got 4 of 29 s and 16 of 21 s before stopping.

Limits: three clips, one person, one cube, one afternoon's light. The same clips were used to choose the settings. The answer key for the order of those four turns came from the search first and the video second.

### The move search on the recorded readings (measured, 2026-12-19)

Turn errors, counted as the edit distance between tidied face turns, with each setting 25% lower and 25% higher, one at a time. The first row is the base setting: beam 400, wrong face 0.4, trust 0.4, turn cost 6, same-face cost 2.

| Setting           | solve-1 (82 turns) | solve-2 (67 turns) | routine |
| ----------------- | ------------------ | ------------------ | ------- |
| base              | 0                  | 0                  | 20      |
| beam × 0.75       | 0                  | 0                  | 12      |
| beam × 1.25       | 0                  | 0                  | 20      |
| wrong face × 0.75 | 0                  | 0                  | 20      |
| wrong face × 1.25 | 0                  | 0                  | 20      |
| trust × 0.75      | 0                  | 40                 | 6       |
| trust × 1.25      | 0                  | 0                  | 13      |
| turn cost × 0.75  | 0                  | 0                  | 15      |
| turn cost × 1.25  | 0                  | 0                  | 6       |
| same face × 0.75  | 0                  | 0                  | 20      |
| same face × 1.25  | 0                  | 0                  | 20      |

Both solves are exact in 10 of 10 and 9 of 10 settings. No setting gets the routine right: the best leaves 6 errors. Raising the turn cost further (10, 14) or halving trust fixes no more of the routine and breaks the solves.

Fit (mean score per counted frame) with the right scramble: 4.59 and 5.02. With ten wrong scrambles: 0.25 to 1.28. The worst one-second stretch of a correct solve fits 1.05 (solve-1) and 1.41 (solve-2). A solve cut 5 s short never joins its two ends and comes back partial.

Where the routine goes wrong, with the base setting (times from the clip's first frame):

- 1.0 to 6.6 s, the six face turns: U, D, L and R are found; the F turn is missed and B comes out as B2 at 6.6 s. The camera sees mostly the white and blue faces here, so F shows only on the white face's row nearest the solver.
- 12.5 to 17 s, the five rotations: no turns are invented here.
- 17.6 to 23 s, M M' M2 M2: the slices are found as pairs of opposite turns, but on the red–orange axis where the checked moves put them on green–blue, with 8 single turns invented between them (D', F, D', U', L2, U, D, U'). The reader sees unusual faces here (yellow, orange, blue) and loses a face for 100 to 180 ms several times.
- 27.7 to 28.5 s, U2 D2 B2: U2 and D2 are found; B2 comes out as F2 L2 F2 next to the clip's longest gap, 256 ms without a frame.

### Ends of the video (measured, 2026-12-19)

Both solves are still for about 1.1 s before the first turn and after the last. Cut one, two or three turns before solved, the search used to invent the missing turns on the last frame, where no frame has to show them, and called the solve full. A scramble missing its last move did the same on the first frame. Now no turn may come before the first frame, and a turn within 300 ms of the first frame means the scramble does not fit; within 300 ms of the last frame of a solve that should end solved, the result is partial.

### A solve that does not start from its scramble (measured, 2026-12-23)

In the app, one wrong scramble turn, or a first turn within 300 ms of the first frame, failed the whole solve with "The turns could not be worked out". Now, when nothing fits the scramble, the search runs backwards over the whole solve from a solved cube, which needs no scramble. On the 17 recorded solves (trained reader) it finds the true start and every turn with one scramble turn reversed. With the video cut to 100 ms before the first turn, 15 are exact and 2 differ by one turn.

The backward search invents turns if the cube is not solved at the end, sometimes with a fit above the floor (3.95 and 5.33). So the last 300 ms must fit a solved cube: solved endings score 8.9 to 15.9, endings one, three and eight turns short score 7.2 at most (8.7 on the solves of 24 December), and the floor is 8. Since 2026-12-24 it is 5 when the scramble is taken as right, see "Sixteen new solves".

### A solve whose start was not seen (measured, 2026-12-23)

Eight solves filmed that day, plus solves 19 and 21, replayed from their readings through the whole analysis. In solve 1, hands cover the cube for most of the first 6 s, nothing fits from the scramble, and the solve failed after the longest wait of all: a second search of the whole solve at double width.

**No more double-width search.** No recorded solve needed it: on all 17 at a beam of 100, 16 at 200 and 6 at 400, the backward search over the last 10 s already met the forward one. When that fails now, the same backward search is carried on to the first frame, which costs at most one search of the solve. If the last 300 ms do not fit a solved cube, it is not carried on. Two solves given a wrong scramble and cut five turns short now fail in 5 s instead of 39 and 45 s, on a busy computer.

**Where the solve is picked up.** Going back from solved, the picture counts as seen while every 3 s average at least 4.3, and it starts one second after the first second that does. The record then begins at the first step seen in full. Whatever step the cube is in when the picture returns is left out, along with the turn list before it: a pair being inserted breaks the cross, and the record would otherwise show a second cross and a wrong case. The solve's window says the start was not seen.

Checked on 18 solves with the first 25%, 40% or 50% blanked or replaced by the badly covered start of solve 1, 54 in all:

| Result                                  | Solves |
| --------------------------------------- | ------ |
| Picked up part way, no step wrong       | 46     |
| No result                               | 5      |
| Full solve with about 28 turns invented | 3      |

Of the 46, 42 have every turn right, and 4 begin with one half of a slice whose other half fell before the cut. The 3 with invented turns came out before this change too. Their replaced part is real footage of another cube, which the older wrong-scramble search follows; hands over the cube should not do this, but nothing rules it out.

Solve 1 now shows pair 3 to PLL. Its cross and first two pairs are listed as not seen (0 to 10.1 s). Pair 2 could have been read correctly, but it was already under way.

**Unsure endings.** When the last frames fit the tracked state better than a solved cube, the backward search cannot change the answer, so it is no longer run.

Time to finish after the stop, old and new code run side by side (processor time, one run each, about 4 to 6 ms a frame while the solve runs):

| Solve | Ending judged | Before | After | Result                                 |
| ----- | ------------- | ------ | ----- | -------------------------------------- |
| 1     | solved        | 29.9 s | 8.0 s | failed before, now pair 3 to PLL       |
| 2     | solved        | 3.3 s  | 3.3 s | same moves                             |
| 3     | +2            | 0.2 s  | 0.3 s | same moves                             |
| 4     | +2            | 0.3 s  | 0.3 s | same moves                             |
| 5     | +2            | 0.3 s  | 0.4 s | same moves                             |
| 6     | unsure        | 2.8 s  | 3.5 s | same moves, tracking lost after pair 3 |
| 7     | unsure        | 2.5 s  | 0.2 s | same moves                             |
| 8     | DNF           | 0.1 s  | 0.2 s | same moves                             |
| 19    | unsure        | 2.3 s  | 0.3 s | same moves                             |
| 21    | unsure        | 2.5 s  | 3.5 s | same moves                             |

Solves 6 and 21 still pay for the backward search, because a solved cube fits their last frames better than the state tracked. Under heavy load every time is about 2.5 times longer.

**Solve 6 is a reading error.** From 17.7 to 18.0 s the far row of the yellow face is in plain view as blue, green, green. The reader calls it white, yellow, yellow in most frames, so the search drops the right state at 18.05 s. Beams of 800 and 1600 lose it at the same frame, and keeping states up to 80 below the best instead of 40 changes nothing. Fixing it means training the reader on frames like these.

### Naming the moves (measured, 2026-12-19)

How the cube is held is followed with the Viterbi algorithm over the 24 holds (weight 0.3, change cost 12 per quarter turn), from which faces are seen and from the reader's orientation against a stored camera viewpoint.

- **The camera viewpoint has to be learned from a clip whose moves are known.** Learned blind from solve-1, it settled on a wrong viewpoint and named 22 of 87 moves right. Fitted to solve-1's checked moves, it named 76 of 87, and the same fit on solve-2 gives nearly the same viewpoint, so the camera really is fixed. The stored viewpoint comes from solve-1; a moved camera needs one clip with known moves (the routine will do).
- **The reader's orientation is rough:** only 42% of frames are within 35 degrees of the fitted viewpoint (median 47 degrees). Following the hold over many frames is what makes it usable.
- **Turns that cancel out:** the search's turns contain pairs such as U2 … U2 that undo each other and only vanish when tidied. They are cancelled after wide moves and slices have claimed their turns, so M M' is kept. A rotation undone before any turn is dropped.
- **Quick back-and-forth rotations are missed:** a hold that lasts about 0.3 s or less (r' U r, or S' then z 0.4 s later) costs more to change into and out of than its frames win back. J Perm's algorithms recover the r' U r in solve-2's Ja perm. At 60 fps each second carries twice the evidence, so the change cost will need checking.

Moves named as the checked lists give them, with the J Perm list as hints:

| Clip    | Moves right      | Wide   | Slices | Rotations | Sure     |
| ------- | ---------------- | ------ | ------ | --------- | -------- |
| solve-1 | 82 of 87         | —      | —      | 2 of 3    | 62 of 84 |
| solve-2 | 70 of 72         | 2/2    | —      | 4 of 4    | 48 of 72 |
| routine | 12 of 18         | —      | 0 of 4 | 4 of 5    | 30 of 43 |
| All     | 164 of 177 (93%) | 2 of 2 | 0 of 4 | 10 of 12  |          |

Without the list, solve-2 gets 69 of 72: the Ja perm's r' U r comes out as L' B L. solve-1's misses are mostly a quick R x' named l, and moves done at the same moment listed in the other order. The routine's slices fail because its face turns are wrong (section above). With all 94 J Perm algorithms, naming adds under 0.2 s per clip.

## 11. Ways to be more accurate (2026-12-18)

**Cubiq,** a web app that rebuilds a solve from a video and its scramble. This comes from watching [its TikTok clip](https://www.tiktok.com/@cubiq.coach/video/7715593937813015839); its website refuses automated visits and was not read. Its method and accuracy are not published in what was seen.

- It works after the solve, not live. The person marks the start and the end.
- Its upload page asks for at least 50 fps and recommends 1080p at 60 fps.
- The example is filmed from the solver's side, close up, with two or three faces in view.
- It names wide moves and rotations (`r`, `d`, `x`, `y'`), and marks moves "uncertain from video".
- Uploads can be used for training.

**Measured on the owner's clips:**

- **Reading each frame through several views of the crop and averaging.** Eight views (tilts, sizes, brightness) raised stickers right from 76, 69 and 66% to 79, 70 and 71%. The search gained more: with 300 states, the first solve was exact in 6 of 12 settings, against 0 of 12 with one view. The second was exact in 6 of 12 either way. Three views (tilts of -20, 0 and 20 degrees) gave the same counts for a third of the work.
- **With several views, every setting that failed put low trust in each frame,** or middling trust with a high cost per turn. The two directions then never met.
- **Following how the cube is held, over the whole solve.** Using which centres are read, the reader's pose, and a cost for changing hold, all 7 whole-cube rotations in the two solves were found and none invented, in 7 of 9 settings. The camera's viewpoint was learned from the first clip and reused, because the camera does not move. Without that, the second clip settled on a wrong viewpoint.
- **Still weak:** the quick `r' U r` in the second solve was missed, and on the routine clip 3 to 9 hold changes out of 9 were wrong.

**Not tested:** training the reader on the owner's solved clips, which now label themselves; 60 fps; a closer or sideways camera; preferring known algorithms when two names fit equally well.

### Training the reader on one solve (measured, 2026-12-19)

The training pipeline runs end to end on the clips that exist: label solve-1 from its exact reconstruction, fine-tune a copy of cubevision v7's reader on those frames for four epochs on the CPU, and judge on solve-2, which it never saw.

Labels replay the face turns the search found, not the named moves (names move times and merge turns). Frames within 150 ms of a turn or a named move are left out, and so is every frame between two turns of one face that undo each other within 1 s, since the search sometimes adds such pairs. That leaves 245 of solve-1's 855 frames and 150 of solve-2's 585. A first version that labelled from the names and kept the frames between undone pairs made the original reader look 0.749 right on solve-1's labels; against the stricter labels it is 0.877, so the first labels were wrong in places.

| Reader             | solve-2 stickers right (of those it calls seen) | solve-2 face turns    |
| ------------------ | ----------------------------------------------- | --------------------- |
| cubevision v7      | 0.832 of 2,751                                  | exact (0 of 67 wrong) |
| trained on solve-1 | 0.805 of 3,049                                  | exact (0 of 67 wrong) |

On its own training frames the trained reader went from 0.877 to 0.917 stickers right. On the held-out solve it calls more stickers visible but gets a smaller share right. By the spec's rule (both numbers must improve) the original reader stays. One solve is far too little to train on; this measured only that the pipeline works. The 15 solves from the new camera position are the real test.

Three things had to be done before the reader would convert to PyTorch, none of which changes what it computes (checked against onnxruntime, largest difference under 1e-6): its one `If` node is replaced by the branch it always takes, its `Clip` limits are made constants, and `GridSample` is mapped to PyTorch's own. The exported reader takes exactly three images per call, the recorder's three tilted views.

## 12. The new camera (measured, 2026-12-20)

An Acer A640 to the solver's side, below the monitor, about 40 cm from the cube, at 2560×1440 and 60 fps (the only mode it offers Windows; it has no low-light setting and held 59.6 to 59.8 fps under auto exposure in a dim room). It sees the cube's back and two sides.

|                                               | Monitor-top webcam, 30 fps (2026-12-18) | New camera, 60 fps |
| --------------------------------------------- | --------------------------------------- | ------------------ |
| Stickers right between turns, original reader | 78 to 83%                               | 89.7 to 94.5%      |
| Two faces readable, labelled frames           | 61 to 71%                               | 73 to 94%          |
| Routine, face turns                           | 20 errors                               | 90 of 90 right     |
| Solves recovered in full                      | 2 of 2                                  | 17 of 17           |

The camera, the frame rate and the light all changed together, so the gain is not the angle's alone. The old routine clip also turned out to run at 22.7 fps, not 30.

- **The routine.** A new one in five lines, each of which returns the cube to solved, with holds written as colours. The owner could not finish an earlier 43-move routine with `E`, `S` and wide moves; nothing showed where a slip happened. The camera viewpoint learned from it names its moves with 16 edits in 88, mostly slow `M` moves named as a rotation with `R` and `L'`.
- **Solves.** 15 solves plus two repeats, at normal speed, 22 to 46 s each. All 17 were recovered in full, the same under four settings, and a scramble with its last move changed was refused for each. One (solve 9) needed a beam of 800. The search used to double its beam once when it did not recover a solve that ends solved; since 2026-12-23 it searches back from solved over the whole solve instead (see below). Two scrambles had slips, found from the video: matching the first seconds against every one- and two-move slip of the written scramble gave `F` for `F'` in one and `L2 D` done twice in the other, and both were then recovered in full.
- **Names.** The owner checked one solve's 59 named moves: all right.
- **Speed.** Reading a 25 s clip takes about 5 minutes on the CPU and 70 s on the laptop's NVIDIA GPU (DirectML). GPU and CPU readings differ after a few frames because the box-following feeds each box into the next; single frames match exactly. Averaging pixels when shrinking, a closer detector crop and a smoothed box all changed stickers right by under ±1%.

### Training on 15 solves (measured, 2026-12-20)

Trained on 13 solves, both repeats and the routine (15,391 labelled frames); solve 11 chose the best round; solves 4, 9 and 14 and the old camera's solve-2 were held back. Each frame's view was tilted ±25°, shifted ±6%, scaled ±12% and relit. A rate of 3×10⁻⁵ wrecked the reader (stickers right fell from 89% to 20% in one round); 3×10⁻⁶ with gradient clipping rose steadily. The best round was the second.

Stickers right, both readers scored on the stickers both call visible:

| Held back           | Original | Trained |
| ------------------- | -------- | ------- |
| solve 4             | 92.8%    | 95.3%   |
| solve 9             | 95.5%    | 97.6%   |
| solve 14            | 91.9%    | 94.7%   |
| old camera, solve-2 | 86.7%    | 85.5%   |

The trained reader also calls 13 to 21% more stickers visible; on stickers either reader calls visible it gets 89.6 to 93.9% right against 79.9 to 83.3%. All three new solves are recovered exactly by both. Without the solved ending, solve 9 has 10 wrong turns with the original and none with the trained reader. On the old camera it is worse (29 wrong turns without the ending), so it is used for the new camera only. Scoring each reader only on the stickers it calls visible gives a misleading tie (90.9 against 90.2% on solve 14), because the trained reader also answers on harder stickers.

### Training on the camera's new position (measured, 2026-12-24)

On the solves recorded on 23 December the shipped reader got 70 to 87% of stickers right, against 88 to 94% on the solves of 20 December. The camera now sees the yellow, orange and green faces most, which the older solves rarely showed. Turning the picture before reading, in steps up to 180°, changed little, so the trouble is not the angle in the picture.

Trained from the shipped reader on 9 of the new position's solves, 11 in the second stage. They filled half of each round and the older solves the other half, and with the frames near a turn labelled in part. Held back: Dec 23 solves 1 and 6, mat-2, and solves 4, 9 and 14. Dec 23 solve 5 and solve 11 chose the rounds. A rate of 1.5×10⁻⁵ swung up and down and was dropped; 3×10⁻⁶ and then 4×10⁻⁶ rose. The reader in use since is the average of the best round of each stage. The held-back solves also helped choose between the stages and their average, so these figures are a little kind to it.

| Held back      | Stickers right | Turns wrong, before | Turns wrong, after |
| -------------- | -------------- | ------------------- | ------------------ |
| Dec 23 solve 1 | 69.5 → 72.0%   | 73 of 73            | 0                  |
| Dec 23 solve 6 | 78.0 → 80.4%   | 15 of 55            | 0                  |
| mat-2          | 86.7 → 88.9%   | 0                   | 0                  |
| solve 4        | 90.2 → 91.1%   | 0                   | 0                  |
| solve 9        | 93.7 → 94.0%   | 0                   | 0                  |
| solve 14       | 88.4 → 89.1%   | 0                   | 0                  |

With every other frame left out, solve 1 is lost by both readers and the others are right with both. Mat-5, which the first stage alone recovers, is still lost, though the second stage trained on it. The second stage alone lost the end of an old camera's solve; the average does not.

### Sixteen new solves (measured, 2026-12-24)

Solves 70 to 85, filmed that evening and trained on by neither reader. Through the app's analysis the older reader gave 15 of 16 right and the one shipped that day 14. The older one missed solve 76, by 3 turns from a wrong start. On 13 of the 16 the two agree on every turn. The two the shipped reader missed came from the search, not the reader:

- **Solve 80** was lost by the shipped reader. About 12 turns fall within one second under the hands, and the forward search drops the true path there. The backward search has it, and the two overlap for a second, but the backward search was not carried that far: the cube at the end scored 7.9 as solved, and the floor was 8. That floor keeps turns from being invented when the start is not known. When the scramble fits, both ends are fixed, so the floor for that case is now 5, and all 95 turns come out right.
- **Solve 71** was not scrambled as listed: 12 stickers differ, clear to see for 3.8 s before the first turn. The turns fitted the scramble in part (3.3), so the true start was never tried. It is now tried whenever the scramble gives no full solve, and is used if it fits better (7.3).

With both changes the shipped reader gives 16 of 16, and the older one still misses solve 76. The ten solves of 23 December come out as before. The risk is invented turns, because a cube one turn short of solved often passes the lower floor: on these solves that ending scores 0.8 to 8.7, and 5 or more on 8 of 15. So the worst case was made on purpose. Eight solves were cut one or two turns short and also covered for 2 s part way, so the forward search is lost, and finished as judged, as unsure and as solved. Twelve whole solves were covered the same way. All 39 results are the same as before the change, and so are 18 milder ones.

### Turns made up at the start (measured, 2026-12-25)

All 32 solves of 23 and 24 December were read by the shipped reader and put through the app's analysis. 28 match their checked turn list. Two were reported as complete with made-up turns at the start: `dec23-1` (14 turns wrong) and `mat-5` (34 wrong). Two have no checked list: solve 71, which fits well throughout, and `mat-3`, whose start looks made up too.

In both, the first seconds are read poorly, and the forward search gets nowhere: in `dec23-1` it follows the bad frames away from the scramble, and `mat-5` was not scrambled as listed. The backward search is right up to the bad frames, then goes on through them and ends in some other start, which was reported as where the cube really began.

- **Join at the scramble.** The cube does not move until the first turn, so the scrambled state is now also tried as standing still up to any frame where the backward search holds exactly that state. With 800 states kept out of about 4 × 10^19, meeting it by chance is not a concern. `dec23-1` now has all 73 turns right. The backward search does not meet the scramble in `mat-3`, `mat-5` or `mat-7`; `mat-7` was not scrambled as listed.
- **Turn down a start that is poorly supported.** A start other than the scramble is used only if the solve fits at least 5 and the frames before the first turn fit it at least as well as they fit the scramble. The floor was chosen on these same solves. Five badly wrong ones scored 4.2 to 4.9, and `dec23-1` (5.6) lost to the scramble, 6.0 against 8.0. Starts with every turn right scored 5.8 or more, and two with 2 turns wrong 5.2 and 5.7. One badly wrong start still passes at 5.7: solve 74 on the older reader with an early scramble move changed. When it is turned down, the solve is picked up from the first step seen well, as in "A solve whose start was not seen". `mat-5` now gives its last part with every turn right, from 12.9 s, and says the rest was not seen. `mat-3` starts at 11.4 s.

No solve that was right before changed. Old and new code were also run side by side on 72 awkward versions of these solves: the last scramble move dropped or changed, an early scramble move changed, the start blanked, the solve cut one or two turns short, frames thinned out, and the 2.5 s before the first turn replaced with frames from later in the solve. 64 came out the same and 8 changed. In five of the replaced starts, 15 to 20 made-up turns became none. In two, a complete solve with made-up turns became a shorter one with none. In the last, a complete solve became a partial one that still has 15 turns wrong.

What is left: with an early scramble move changed, `dec23-1` still comes out complete with 14 turns wrong, because the scramble it is given cannot be met and fits worse than the made-up start.

### Joining two halves that do not meet (tried and dropped, 2026-12-25)

When the forward and backward searches end up to 3 turns apart, the missing turns can be looked up. On 56 solves with 1 or 2 s covered, that raised the fully right ones from 16 to 25 and the wrong ones from 2 to 3, and doubled the wait. On thinned-out frames it gained nothing. Without the rule that all candidates must agree, it called one solve complete with 12 turns wrong. No real solve so far needs it, so it was left out.

### A shorter wait after the stop (measured, 2026-12-25)

Most of the wait was the backward search over the last 10 s. It now goes back 3 s first, and on to 10 s and then to the first frame only if that does not give a full solve.

On the 32 solves of 23 and 24 December, going back 10, 5, 3, 2 or 1 s first gave the same number of wrong turns every time. 3 s was kept to leave some room. Old and new code were also run on 165 awkward versions of 15 of these solves (cut short, frames thinned out, 1 or 2 s covered, a wrong scramble, the start replaced). All came out the same but two, which differ by 0.01 in the fit and have no turn wrong either way.

Time to finish, one solve at a time on an idle computer: 2.0 to 2.4 s before, 0.6 to 0.9 s after, on six solves whose end is seen well. A solve that needs the longer search gains nothing: solve 80 took 5.7 s before and 6.4 s after.

### When the graphics card is overloaded (measured, 2026-12-25)

The owner reported "Scramble not checked" far more often, and solves without an analysis. To look for the cause, the real app ran in a second browser with a recording as its camera: solve #70, from its scramble to its end.

On a free card the app was fine, and also with 8 processor cores kept busy. It went wrong when something else used the graphics card. One CubeMetrics tab left open is enough, because between solves the app read every frame it could. With a second tab open and idle, one run of each:

|                                       | Before   | Now     |
| ------------------------------------- | -------- | ------- |
| Frames waiting before the start       | 34 to 36 | 1 to 3  |
| Frames waiting during the solve       | 28 to 52 | 3 to 10 |
| Frames of the solve that came through | 582      | 774     |
| Analysis shown after the stop         | 5.7 s    | 1.7 s   |

What changed:

- **Fewer frames between solves.** The app now reads about 15 a second, and every frame again once the hands rest for the hands-free timer. Eight recorded scrambles are followed to the end at 60, 15 and 8 frames a second alike (a ninth was not scrambled from solved and is never checked). Of 51 scrambles with a planted mistake, the right fix was listed for 45 at 15 frames a second and 48 at 60; after the fix 50 of 51 went on, at both rates. At 10 a second only 46 went on.
- **"Couldn't tell if this was solved" on a solved cube.** The ending needed 6 readings in the 350 ms around the stop. A busy card managed 5, all of them clearly solved. It now needs 3. Thinned to 3 readings, 8 filmed endings gave the same answer as with all of them, and 15 real solves were called solved in 74 of 75 tries, unsure once and wrong never.
- **A camera judged once.** The frame rate was measured from the camera's first 30 frames only. If those came slowly, the webcam was "too slow" for good, and nothing was read until it was turned off and on. It is now measured until it passes.
- **Late readings.** Readings that arrived after a solve was handed over still went to the turn search, which answered with an error. They are dropped now.

A heavier load during the solve itself could still lose frames; the next section deals with that. "Scramble not checked" came up in these runs only when the reader was still loading as the scramble began, so it is not proven that this was the owner's case.

### Reading a solve while a game runs (measured, 2026-12-25)

To test this, a page that draws like a game ran in a second browser and kept the graphics card busy the whole time, at about 35 frames a second. The app got its camera from a raw video file through the browser's own test camera, so that the camera itself did not need the card. One run of each:

|                                  | Solve 70, before | Solve 70, now | Solve 82, before | Solve 82, now |
| -------------------------------- | ---------------- | ------------- | ---------------- | ------------- |
| Camera frames a second           | 53               | 54            | 54               | 54            |
| Frames read a second             | 30               | 54            | 30               | 54            |
| Turns wrong or missing, replayed | 0 of 106         | 0 of 106      | 15 of 84         | 0 of 84       |
| Analysis shown after the stop    | 5.7 s            | 2.2 s         | 9.9 s            | 3.1 s         |

Solve 82 was reported as partial before, and is complete now. On a free card nothing changed: every frame read, 0 of 106 wrong, 1.3 s. The pretend game kept its frame rate.

**The cause was the copying of camera frames to the card, not the reading.** Under this load, reading 72 pictures took about 0.5 s with no camera frames arriving, and 4.5 s while the browser copied 53 frames a second to the card with `copyExternalImageToTexture`. Most likely each copy waits for its own turn behind the game. Taking the frame's bytes with `copyTo` and handing them over with `writeTexture` brings it back to 0.5 s. The colours differ by 0.2 to 0.5 steps of 255 on average, with no lean either way. If the browser will not give the bytes, the old way is used.

Three more changes:

- **One look instead of three while behind.** Every frame is normally read three times, tilted by -20, 0 and 20 degrees. While 16 frames or more wait, each is read once, with the tilt taking turns: 0, -20, 0, 20. On the 32 solves of 23 and 24 December:

  | Looks                                    | Frames a second | Complete | No wrong turn |
  | ---------------------------------------- | --------------- | -------- | ------------- |
  | Three, every frame                       | 60              | 32       | 29            |
  | One, tilts taking turns                  | 60              | 32       | 29            |
  | One, always upright                      | 60              | 31       | 28            |
  | Three, every second frame                | 30              | 29       | 26            |
  | One, tilts taking turns, 2 of 3 frames   | 40              | 30       | 27            |
  | One, tilts taking turns, every 2nd frame | 30              | 30       | 26            |

  Every frame counts for more than every look. The chance that a layer is turning, which the hands-free timer uses, is a little less steady from one look: it falls on the other side of a half in 8 to 10% of frames.

- **Up to 72 frames at once, not 24.** Under load a batch mostly waits for its turn, so fewer and larger batches read more.
- **Frames are dropped later.** Every second frame was left out as soon as 8 were waiting. Now that starts at 96, which the runs above never reached.

The reader also kept a piece of graphics memory for every batch size it had ever met, which could add up to 900 MB. It now keeps the last four.

Tried and left out: handing the card more work at a time (`maxNumPendingDispatches` 64 or 256 instead of 16) read about 5% faster but took the game's slowest frames from 87 to 140 ms. Finding the cube in every third frame only and filling in the rest changed no solve, but gained little once the copying was fixed.

Not tested: a real game, a real webcam under load, and Brave.

### A turn seen in two quick parts (measured, 2026-12-25)

An M turn is two layers turning together. When one of them was seen as two quick quarter turns, the group of turns no longer matched any known algorithm, so a U perm was listed with outer turns instead of M moves. Now, if the turns as seen match nothing, quick parts of one layer (up to 250 ms apart) are joined and tried again. A slow correction stays two moves, and turns that would cancel out are never joined.

On the 32 solves of 23 and 24 December, 51 of 84 last-layer steps now match an algorithm in the known list, up from 49. The list of moves changed in three solves: two U perms and one pair of U turns. Many of the others are the owner's own algorithms, which are not in the list and were named correctly.

Looked at and left alone: `x' x`, a tilt of the cube to peek at a side, appears 26 times in 236 steps. The measured angle does not tell a peek from a real rotation, so both stay listed.

The list now ends at the last turn. Putting the cube down after the solve was read as rotations in 10 of the 32 solves: they stood behind the last step's moves, and the replayed cube turned over at the end. Solves saved before this keep them.

### Turns lost behind the hands, and slower cameras (measured, 2026-12-26)

At 30 frames a second, solves 74 and 82 lost their last 11 to 15 turns. The right answer scored best in both, but the search had dropped it. It keeps the 800 best guesses per frame. During a burst of turns behind the hands, thousands of guesses fit about equally well, and the right one, 12 to 18 points behind, was cut although guesses up to 40 behind may stay.

When nothing else gives a full solve, there is now one more search, only over the stretch where the trail was lost:

- **Finding the stretch.** The forward search is right before it and the backward search after it, so the sum of their best scores is highest there. The stretch is every frame within 30 of that highest sum, plus 0.3 s on each side. If it is longer than 3.5 s, the solve stays as it was.
- **Searching it.** From the forward search's 800 best guesses, keeping 8,000 guesses up to 30 behind. Between frames more than 25 ms apart it may add turns without scoring them, because an M move is two turns and may fall between two frames.
- **Joining it** to the backward search, judged by the same rules as any other solve.

The 32 solves of 23 and 24 December, with every frame, every second and every third (30 of them have an answer key; two sets of frames each for the slower ones):

| Frames a second | Complete before | Complete after | No wrong turn before | No wrong turn after |
| --------------- | --------------- | -------------- | -------------------- | ------------------- |
| 60              | 32              | 32             | 29                   | 29                  |
| 30              | 29, 29          | 31, 30         | 26, 27               | 28, 28              |
| 20              | 26, 24          | 27, 25         | 21, 21               | 22, 22              |

Solves already read in full are not touched. The others wait about 2 to 5 s longer, whether or not it helps. In simulation, six turns made in 0.3 s behind the hands went from never found to found every time; seven were found in one of four tries, and with nine it still says the solve is incomplete.

To see whether it makes turns up, old and new code read 41 recordings again with 0.3 s or 0.6 s covered in the middle, or with a wrong scramble (117 runs). Two came out differently, both from incomplete to no wrong turn.

Tried and left out: showing the search each slow frame twice, or letting it add turns between frames everywhere, fixed one solve and lost others. Keeping only guesses up to 25 behind was twice as fast but lost solve 74 again.

### Reading one step at a time (measured, 2026-12-26)

A try in the trainer starts from a known state and ends when one step is done, so the cube is usually not solved at the end. To see whether the search still finds the turns, 20 recorded solves of 20 to 25 December were cut into their steps. Each piece starts 0.4 s before its first turn, with the last three readings before that repeated for half a second, and runs to 0.5 s after the step or to the next turn. A cross, a last pair and an OLL are searched forward only. A PLL is read like a solve, because it ends solved.

Each piece is compared with the same stretch of the whole solve's own reading. This tests the cutting, not the reader, which was trained on some of these solves.

| Step      | Pieces | Read at 60 fps | Turning time within 0.02 s | Largest error | Read at 30 fps | Within 0.02 s | Largest error |
| --------- | ------ | -------------- | -------------------------- | ------------- | -------------- | ------------- | ------------- |
| Cross     | 20     | 17             | 15                         | 0.14 s        | 16             | 11            | 0.21 s        |
| Last pair | 19     | 19             | 19                         | 0.02 s        | 18             | 16            | 0.05 s        |
| OLL       | 19     | 19             | 18                         | 0.10 s        | 18             | 10            | 0.21 s        |
| PLL       | 18     | 18             | 14                         | 0.11 s        | 18             | 12            | 0.27 s        |

- **A step can be done, broken and done again.** In 7 crosses and 2 OLLs the step was first done 0.8 to 5.1 s before the solve moved on. The time of a try ends at that first moment, because the search stops the step where it is first reached.
- **Tries stopped too early are not called done.** In 43 pieces the readings were frozen 0.12 s before the last turn's time. In 5 of them the step had already been done once, so those count. Of the other 38, 2 last pairs counted as done, with an end 0.08 and 0.16 s early.
- **A search that must end on the step** was tried and dropped. It found nothing the forward search missed, and it called tries done that were stopped a turn early.

### A camera that stalls, and solves that do not end solved (measured, 2026-12-26)

A busy computer can stop the camera for a moment. To see what that does, the 32 solves of 23 and 24 December were read with stretches of frames taken out: a mild version (0.15 s about every 2 s) and a harsh one (0.17 s about every 0.7 s, more than was seen beside a pretend game).

Solves that end solved held up, because the search also works backwards from the solved cube. Solves that ended +2 or DNF were only searched forwards. When a stall lost the trail near the end, it was never found again, and 6 to 38 wrong turns were shown as a complete solve.

- **+2.** When the last 0.3 s clearly show a cube one turn from solved, and that is not the cube being tracked, the search now also works back from that cube. "Clearly" is the rule already used to judge an ending: a fit of 6 or more, and 1.5 ahead of the next best. In the lost +2s the true cube fitted at 12 or more and the next best at about 10 or less.
- **DNF.** There is no known cube to work back from, so the reader says where it lost the trail. If the fit from some point to the end, at least 2 s, stays under 3.7, the turns after the point where it fell furthest behind are dropped and the solve is marked partly followed. This is only checked when the ending is unsure. When the picture at the end agrees with the tracked cube, 95 of 96 readings had no wrong turn.

There are only three filmed DNFs, so more were made by stopping 27 solves with an answer key at a pause before their end. Runs with an answer key, before and after:

| Set                                     | Runs | No wrong turn before | After | Complete but wrong before | After |
| --------------------------------------- | ---- | -------------------- | ----- | ------------------------- | ----- |
| No stalls                               | 30   | 29                   | 29    | 0                         | 0     |
| Mild stalls                             | 60   | 56                   | 56    | 1                         | 1     |
| Harsh stalls                            | 60   | 49                   | 53    | 6                         | 0     |
| Real DNFs and solves stopped at a pause | 184  | 159                  | 158   | 12                        | 7     |

- Two solves miss turns without showing a wrong one: `mat-5`, and `dec23-1` with harsh stalls. Their start could not be read, the app says so, and every turn it does show is right. An earlier version of this table counted them as complete but wrong.
- The one mild stall still wrong hid several turns in 0.2 s (`dec24-82`, 5 wrong turns). The right turns score better, but the search drops them. Adding empty frames during the stall did not help.
- One right reading of a stopped solve is now cut short: the hands cover the cube for its last seconds, and the fit there is 3.1. The lowest of the other 59 right ones is 4.0, and lost trails were at 3.5 or less, except three that had only 3 or 4 wrong turns.
- In three runs of one stopped solve, the dimly seen cube looks solved although it is not. Only one turn is kept then, and the solve says its start was not seen.
- The limit is measured on this camera. The simulated camera reads far more cleanly (a fit of 24, against about 6 for real solves), so its tests use many more misread stickers.
- Still wrong: one +2 with a mild stall keeps only its first turns, because two poor stretches close together count as one that is too long.

### Showing only the turns before the ones that were lost (measured, 2026-12-26)

When a solve ends solved but the forward and backward searches cannot be joined, the app shows the solve as partly followed. It used to show the forward search's turns to the very end, also the made-up ones after it lost the cube.

The two searches stop agreeing around the turns that were lost. The start of that stretch (every frame within 30 of the highest sum of both scores, as in the wider search) is now where the shown turns end. In all 7 readings below it came before the first wrong or missing turn, by 0.3 to 2.6 s.

The 30 solves with an answer key, with every frame, every second and every third (two sets of frames each for the slower ones), counting only what the app says it saw:

| Frames a second | Shows a wrong turn before | After |
| --------------- | ------------------------- | ----- |
| 60              | 0                         | 0     |
| 30              | 0, 1                      | 0, 0  |
| 20              | 3, 5                      | 1, 1  |

- Those 7 readings went from 11 to 25 wrong turns to none.
- The two left are DNFs, which have no solved cube to search back from.
- With the cube covered for 1 to 5 s in the middle of a solve, 16 readings were shown in part. They lose up to 4 right turns, and the only one with a wrong turn no longer has it.
- Tried and dropped: keeping everything after a long poor stretch when the picture at the end agrees with the tracked cube. It would have saved one +2 that keeps only its first turns, but 15 of 16 such readings were already kept in full, and the other one had 21 wrong turns.

### Turns cost less with a slow camera (measured, 2026-12-26)

Every turn the search adds costs a fixed amount, so that it does not explain a misread sticker with turns that were never made. That price was 6, chosen on three clips on 19 December.

In 11 of 12 readings lost at 20 or 30 frames a second, the right turns ended far ahead of the ones the search kept. They had been dropped on the way, because a few quick turns cost more than the one or two blurred frames between them could earn back. In two solves with false joins (see below), the wrong answer led the right one by only 1 to 4 points, because it was 2 to 5 turns shorter.

A price of 3 helps slow cameras and hurts quick ones (solves read without a mistake):

| Frames a second | Price 6  | Price 3  |
| --------------- | -------- | -------- |
| 60              | 29 of 30 | 26 of 30 |
| 30              | 56 of 60 | 58 of 60 |
| 20              | 46 of 60 | 56 of 60 |
| 15              | 11 of 30 | 27 of 30 |

So the price now follows the camera: 6 at 60 frames a second, 2 less for each doubling of the time between frames, and never less than 3. The time is the median of the last 9 gaps, so one skipped frame or a stall changes nothing. With the price taken from each gap alone, `dec23-1` was lost at 60 frames a second.

The 30 solves with an answer key:

| Frames a second | Right before | Right after | Shows a wrong turn before | After |
| --------------- | ------------ | ----------- | ------------------------- | ----- |
| 60              | 29 of 30     | 29 of 30    | 0                         | 0     |
| 30              | 56 of 60     | 58 of 60    | 0                         | 0     |
| 20              | 46 of 60     | 56 of 60    | 2                         | 2     |
| 15              | 11 of 30     | 27 of 30    | 4                         | 0     |

Other checks, old price against new:

- **Stalls at 60 frames a second:** all 128 readings are the same as before.
- **Solves stopped at a pause (DNFs):** at 15 frames a second, 31 of 53 were right before and 46 after. At 20 it was 42 and 46, at 30 it was 44 and 46. Complete readings with a wrong turn went from 5 to 7 of 159.
- **Cube covered in the middle, at 20 frames a second:** 12 of 76 right before and 17 after. 8 showed a wrong turn before and 6 after.
- **One scramble turn changed, at 15 to 30 frames a second:** of 90 readings, 18 found the true start and every turn before, and 36 after. Those with more than 3 wrong turns went from 7 to 11, about the same share of the ones shown.

What it does not fix:

- `mat-5` was not scrambled as listed and its first seconds are read poorly. At 20 frames a second it used to give no result. Now it is shown complete from another start, with 28 wrong turns. A floor on the worst second of the fit does not separate such starts: true ones scored as low as 0.8 and wrong ones as high as 2.6.
- Slower cameras were made by leaving frames out of 60 frames a second recordings. A real slow camera also blurs more, and none was tried.

Tried and dropped:

- **Two turns between frames.** A step without a frame in every long gap gained one reading of 12. Opposite turns taken as one step gained none of the 5 it was tried on.
- **Joining across missing turns.** When both searches hold the right turns but 1 to 3 turns apart, they can be joined by trying every turn in between. It completed 5 of 8 lost solves, but 3 of those had 5 to 12 wrong turns.

### One slip in the scramble (measured, 2026-12-26)

In solve 71 the cube lies still and well in view before the first turn, but fits the listed scramble badly. Trying every single slip shows why: the first move was made as L instead of L'. The search backwards from the solved end, which knows nothing of this, ends in exactly that cube. Until now such a solve was lost from the start. The app could only work backwards from the solved cube, which takes long and cannot work for a +2 or a DNF.

Now the first 0.5 s of pictures are compared with the scramble and with every cube one slip away: a move skipped, made differently, or one extra. That is about 700 cubes for 20 moves, and took up to 40 ms. The search starts again from the slipped cube when all of these hold:

- It fits at least 4 better than the scramble. The fit here is the summed log chance of all stickers in view, with a guess at 0.
- It reaches at least 75% of the best fit any cube could have.
- It leads the next slip by at least 1.
- It is not one turn past the scramble. That could just as well be the first turn of the solve, made right after the timer was armed.

These limits, without the last rule, were tried on 24 solves with a 20-move scramble, in several half seconds before the first turn. No right scramble was changed. Of 4,120 made-up slips, 2,905 were repaired and none to a wrong cube. Lower limits gave false alarms, for example a share of 60%.

Then whole solves, old code against new, for 25 solves with an answer key and one random scramble move skipped or turned the wrong way:

| Frames a second | Ends          | Every turn right before | After | No result before | After |
| --------------- | ------------- | ----------------------- | ----- | ---------------- | ----- |
| 60              | solved        | 11 of 25                | 19    | 8                | 0     |
| 30              | solved        | 10 of 25                | 19    | 8                | 0     |
| 20              | solved        | 10 of 25                | 19    | 8                | 1     |
| 30              | stopped early | 0 of 24                 | 16    | 22               | 5     |

- No solve came out worse. Working out the solves that ended solved took 1 to 3 s in the middle case, down from 8 to 21 s, with 14 running at once. Solve 71 went from 11 s to 2 s.
- With the right scramble, 75 readings that start 0.12 to 0.6 s before the first turn are the same as before.
- Not repaired: two or more slips (`mat-3`, `mat-5` and `mat-7`, with scrambles of about 70 to 100 moves, probably have several), a slip in the last move that leaves the cube one turn away, and cubes seen poorly before the first turn. Those are still worked out backwards from the end.

## Not verified

- Accuracy on a clip that was not used to choose the settings, or in other light.
- Whether a smaller network keeps cubevision's accuracy.
- Whether a webcam can show which layer is turning at 30 fps.
- Decoding a real iPhone HEVC clip. H.264 avoids the question.
- The delay between a C920 frame being exposed and arriving.
