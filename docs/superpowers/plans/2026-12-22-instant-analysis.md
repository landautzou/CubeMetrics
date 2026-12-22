# Instant solve analysis: plan

**Spec:** docs/superpowers/specs/2026-12-22-instant-analysis-design.md

## What changes

When the owner stops the timer, the app shows the moves, the CFOP steps, the cases, and a speed graph under the solve's video within about 2 seconds. The cube is read in the browser during the solve. No Python runs.

## Landing order

| PR  | Name                           | Waits for  | Review by the owner before it lands |
| --- | ------------------------------ | ---------- | ----------------------------------- |
| A   | Reader takes any batch size    | nothing    | no                                  |
| B   | Turn search that streams       | nothing    | no                                  |
| C   | Analysis record with steps     | nothing    | no                                  |
| D   | Case recognition               | nothing    | no                                  |
| E   | Reader in the browser          | A          | no                                  |
| F   | Live analysis after each solve | B, C, D, E | yes                                 |
| G   | Analysis view under the video  | C, D       | yes                                 |
| H   | Uploaded videos                | F          | yes                                 |

A, B, C and D start together from cube-move-search. E starts when A lands. G starts when C and D land. F starts when B, C, D and E land. H comes last.

Each PR is built by one agent on its own branch and worktree, cut from cube-move-search. I review the diff, run the checks myself, and fold it into cube-move-search. Nothing is pushed or merged to main.

### Files each PR may touch

| PR  | Files                                                                                                                                                                                                    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | tools/training/train.py, tools/training/README.md                                                                                                                                                        |
| B   | src/tracking/search.ts, src/tracking/reconstruct.ts, their tests                                                                                                                                         |
| C   | src/storage/solveStore.ts, src/storage/library.ts, src/storage/localSolves.ts, src/storage/memorySolveStore.ts, src/platform/browserSolveStore.ts, their tests                                           |
| D   | new src/tracking/cases.ts and its test, new src/tracking/caseTable.ts, tools/algorithms/fetch-jperm.mjs, new tools/algorithms/case-table.mjs                                                             |
| E   | new src/reading/ (worker, crop, finder, combine), its tests, package.json for onnxruntime-web                                                                                                            |
| F   | new src/analysis/ (session state machine, search worker), src/app/App.tsx, src/app/useTimer.ts hookup, src/settings/settings.ts, new setup dialog in src/viz/, tools/training/labels.ts (habits command) |
| G   | new src/viz/Analysis.tsx, src/viz/SolvePopup.tsx, src/app/app.css                                                                                                                                        |
| H   | src/app/useCapture.ts, src/analysis/                                                                                                                                                                     |

Two PRs that run at the same time never share a file.

## Global rules for every PR

- `npm run check` passes. No comments in src/ or lint/.
- Never commit video, images, .onnx files, the J Perm list, or anything under clips/.
- No code from magic-stew or cubed-core. Do not access cubiq.coach.
- Scripted edits on Windows use utf-8 and newline=''.
- Do not open the real webcam. Live checks use a recorded clip as a fake camera in a headless browser over the DevTools protocol.
- Tests assert what a user of the code can observe.

---

## PR A: reader takes any batch size

- [ ] Depends on: nothing.
- [ ] Files: tools/training/train.py, tools/training/README.md.
- [ ] Change: `save()` exports with a dynamic first dimension named `batch` on the input and on all four outputs. A new `reexport <in.onnx> <out.onnx>` command converts an existing trained reader with the same onnx2torch path `train.py` already uses, then saves it with `save()`.
- [ ] Result: clips/models/reader-acer-60.onnx is re-exported as clips/models/reader-acer-60-any.onnx, which takes 1, 3, 8 or 24 views.
- [ ] Unit: a script run with the training venv feeds the same 3 crops from a real clip to the old and the new model. Every output differs by at most 1e-4. The new model also runs at batch 1 and 24.
- [ ] Live: `record.py` with the new model on new-1's video gives readings whose turn search has 0 turn errors against new-1's key.
- [ ] Perf: none. The change does not touch any running code path.

## PR B: turn search that streams

- [ ] Depends on: nothing.
- [ ] Files: src/tracking/search.ts, src/tracking/reconstruct.ts, their tests.
- [ ] Change: the beam search becomes an object that takes one reading at a time, `startSearch(start, settings)` with `push(reading)` and `steps`. The still-frame weights are worked out as readings arrive. They already depend only on earlier frames. `findTurns` joins the forward search with a backward search over the last `TAIL = 10_000` ms instead of all readings. The old whole-clip backward search is deleted.
- [ ] Result: offline tools and the app share one search. After the last reading, about 1.5 s of work remains.
- [ ] Unit: the existing search and reconstruct tests pass unchanged. A new test pushes the solve-3-60 fixture one reading at a time and gets the same turns as `findTurns` on the whole array. A new test shows the tail join recovers a solve whose forward search alone ends unsolved. Use a simulated clip with a late ambiguous stretch.
- [ ] Live: the scoring script over all 15 trained clips gives 0 turn errors against the current two-way search. Scratch script fwd3.ts already shows this for the method.
- [ ] Perf: work after the last reading, measured in Node on new-12 (45.9 s). Trunk baseline is the full two-way search, 13.9 s. Fails above 2.0 s. Run 3 times and report the spread.

## PR C: analysis record with steps

- [ ] Depends on: nothing.
- [ ] Files: the storage files listed above and their tests.
- [ ] Change: `AnalysisRecord` takes the shape in the spec. `phases` is replaced by `steps`, and `videoStart`, `outcome` and `colour` are added. Records are parsed where they are loaded. An old record with `phases` loads with `steps: []`, `outcome: "none"`, `videoStart: null`, `colour: null`. The store gains `saveAnalysis(record)`, which replaces the record with the same id, and `analyses()`, which returns every record. All three stores implement both.
- [ ] Result: the app can save an analysis after the solve is already saved and read every analysis back to work out averages.
- [ ] Unit: save then load round-trips a full record in each store. An old-shape record loads with empty steps. `saveAnalysis` twice with the same id leaves one record. Removing a solve removes its analysis.
- [ ] Live: in the real app in headless Brave, finish one solve, save an analysis through the store, reload the page, and read it back unchanged.
- [ ] Perf: `analyses()` with 1000 records of 70 moves each in IndexedDB. Fails above 150 ms. The baseline does not exist yet, so record the number.

## PR D: case recognition

- [ ] Depends on: nothing.
- [ ] Files: listed above.
- [ ] Change: `fetch-jperm.mjs` also fetches J Perm's F2L list. A new `case-table.mjs` reads the local J Perm list and writes `src/tracking/caseTable.ts`. The table holds patterns with their numbers and names only, no algorithms. The patterns are OLL 1 to 57, PLL by name, two-look edge shapes (dot, L, line), OCLL, corner permutation (adjacent, diagonal), and F2L case numbers. Each pattern is canonical under U turns and, for F2L, under which slot. `cases.ts` exports `stepCases(scramble, moves, steps): StepRecord[]`. It fills `case` for every step and `whole` for the first part of a two-look OLL or PLL.
- [ ] Result: every step of a solve has a case label.
- [ ] Unit: Sune's inverse on a solved cube gives `OLL 27`. A T perm gives `PLL T`, and so does a T perm with a U turn before it. A two-look OLL fixture gives `EO line` with `whole` set to the matching OLL number, then `OCLL` for the second part. A pair inserted with `R U' R'` gets one fixed F2L number in every slot. Real solve 3 gives the cases its known moves imply. The generated table has 57 OLL patterns and 21 PLL patterns, each unique.
- [ ] Live: run `stepCases` on the 4 keyed solves and print the cases. The owner checks them against the videos in the review list.
- [ ] Perf: `stepCases` on a 90-move solve. Fails above 10 ms.

## PR E: reader in the browser

- [ ] Depends on: A.
- [ ] Files: new src/reading/ and package.json.
- [ ] Change: a worker that takes video frames, follows the cube with the detector as record.py's `Finder` does, crops 3 tilted views per frame, runs the detector and the reader on 8 frames per GPU call, and combines the outputs into `Reading` values as record.py's `combine` does. It takes the model bytes as input. It reports its lag, meaning how many frames wait to be read.
- [ ] Result: the browser gives readings equivalent to the Python ones.
- [ ] Unit: the crop maps a known box and tilt to the same corner points as record.py's `square`. `combine` on fixed outputs matches numbers computed by record.py. The finder looks over tiles when it has no box and follows the box when it has one.
- [ ] Live: feed new-1 to new-4 as a 60 fps fake camera in headless Brave. The browser readings, passed to `findTurns`, give 0 turn errors against each key.
- [ ] Perf: lag at the end of a 30 s clip at 60 fps on the owner's GPU. Baseline is the Python reader at 35 fps, about 0.6 times real time. Fails if the lag at the end is above 0.5 s. Report the GPU time per batch.

## PR F: live analysis after each solve

- [ ] Depends on: B, C, D, E.
- [ ] Files: listed above.
- [ ] Change: a session with the states idle, reading, finishing, done, and failed. Reading starts when the timer is armed and stops at the stop. A search worker pushes each reading into the streaming search. At the stop, the session drains the reader, runs the tail join, names the moves with the owner's habits, finds the steps and cases, and saves the analysis with `saveAnalysis`. A one-time setup dialog takes the reader, detector, J Perm list and habits file and keeps them in browser storage. It then times the reader and shows the Windows graphics setting if reading cannot keep up. `labels.mjs habits` writes the habits file from the answer keys.
- [ ] Result: about 2 seconds after the stop, the solve has a saved analysis.
- [ ] Unit: the session moves through its states for a finished solve, a solve with no cube seen, and a solve stopped before any turn. It saves nothing on failure and reports why. The habits command reads the 4 keys and writes the layers they use.
- [ ] Live: the real app in headless Brave with new-1 as a fake camera. Arm and stop the timer at the clip's solve times. The saved analysis has new-1's key moves and a step for every CFOP stage.
- [ ] Perf: time from the stop until the analysis is saved, on the owner's laptop, for new-12 (the longest). Fails above 2.5 s.
- [ ] The owner tries it with the real camera before it lands.

## PR G: analysis view under the video

- [ ] Depends on: C, D.
- [ ] Files: listed above.
- [ ] Change: under the saved video in the solve window, a speed line of turns per second over time, a coloured band per step, a tick per move, and a playhead that follows the video. Clicking the graph moves the video. Below it, one row per step, `PLL T perm look: 0.9 | turn: 1.80`, and an average row beneath, `average: look: 0.9, turn 1.6`. The average covers every earlier solve with the same step and case. A two-look part also shows the one-look average for its `whole` case when there is one. OLL and F2L rows show the owner's moves and the J Perm algorithm, with an animated cube from `cubing`.
- [ ] Result: the owner opens a solve and sees where the time went.
- [ ] Unit: rows render in the owner's format from a fixture record. The average row uses only earlier solves with the same case. A row with no history shows no average row. Clicking the graph at a time asks the video to move to that time.
- [ ] Live: in headless Brave, open a solve with a fixture video and analysis. Take screenshots before and after a click on the graph, and check that the playhead and video time moved to the clicked time.
- [ ] Perf: time to open the window with 1000 stored analyses. Fails above 300 ms.
- [ ] The owner reviews the look before it lands.

## PR H: uploaded videos

- [ ] Depends on: F.
- [ ] Files: listed above.
- [ ] Change: an uploaded video goes through the same reader and session as the camera, as fast as the reader allows.
- [ ] Result: the owner uploads an old solve video and gets the same analysis.
- [ ] Unit: the session takes a file source and ends in done.
- [ ] Live: upload new-1's video in headless Brave. The saved analysis has new-1's key moves.
- [ ] Perf: total time for new-1 (21.9 s of solve). Fails above 22 s, which is real time.
- [ ] The owner tries one upload before it lands.

## Still unproven

- Whether browser crops give the same turns as OpenCV crops. PR E's live check settles it.
- Whether the GPU keeps up while the browser also records the video. PR F measures it with recording on.
- How well F2L case numbers match what the owner sees. The owner checks this in PR D.
- How far camera timestamps drift from the video's own clock. PR F checks it with a one-frame bound.
- All timings so far are single-machine numbers from one session.
