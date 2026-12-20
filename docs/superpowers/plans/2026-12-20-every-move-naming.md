# Every Move Naming Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Name every layer turn and every rotation the solver made, including undo pairs, slow slices and look-and-return rotations. Check the result against the owner's answer keys and through owner review videos.

**Architecture:** The face-turn search (`findTurns`) is unchanged. `nameMoves` in `src/tracking/naming.ts` stops cancelling: every raw turn lands in exactly one named move. It joins quarter turns only with no stop between them, pairs opposite faces into slices over a wider window, and lists every held hold change. A small measuring layer (`nameErrors`, `firstTurn`, a `names` command) scores the named list against keys. A review tool turns the kept cube pictures into videos the owner corrects.

**Tech Stack:** TypeScript (vitest, oxlint, prettier, `npm run check`), Node bundles via rolldown, Python 3.12 (`clips/training/venv-gpu`, OpenCV, onnxruntime-directml) for the tools.

**Spec:** `docs/superpowers/specs/2026-12-20-every-move-naming-design.md`

## Global Constraints

- Commit only on branch `cube-move-search`. Never push or merge without the owner asking.
- Never commit video, images, `.onnx` models, the J Perm list, or anything under `clips/`. Sticker readings may be committed as fixtures under `src/fixtures/readings/`.
- No comments in `src/` or `lint/`.
- `npm run check` must pass before every commit.
- Scripted Python edits of repo files use `encoding="utf-8", newline=""` (Windows CRLF).
- Naming never changes the cube: the named list applied to the start hold gives, after `recentre`, the same cube as the raw turns.
- Every raw turn found by the search ends up in exactly one named move. Naming never adds or removes a layer turn.
- A move list without the timer starts at the first move with a layer turn. Leading `x`, `y`, `z` are left out of the shown list, but `nameMoves` itself still returns them, because `frameLabels` needs the full hold track.
- Do not change `findTurns`, `tidyTurns`, `labels.ts` `frameLabels`, or the reader.
- Tuned thresholds and before/after scores go in the build log (`.superpowers/sdd/<plan>/progress.md`) and in `docs/research/cube-tracking.md`.

## Review Focus

1. **A fast real `U2`** (two quarter-turn detections about 40–90 ms apart, same direction) must stay one `U2`, not become `U U`. Pinned by a test in Task 4.
2. **Two deliberate `U` turns about 250–300 ms apart** must stay `U U`. Pinned in Task 4 (`M2 M2` at 290 ms in the slices video, plus a synthetic `U U`).
3. **A real `R L'` with the centres clearly unmoved** stays `R L'` and never becomes a slice plus a rotation. Pinned by the existing `"R L' U"` case and a new 400 ms-apart case in Task 4.
4. **A regrip wobble**, a pose stretch under the tilt threshold that comes straight back, lists no rotation. Pinned in Task 4.
5. **A solve whose search ended partial or noFit** still gets a names file and a review video for the part found. The `names` command reports the outcome and never crashes. Pinned in Task 2 by running it on a partial clip (the original-reader `new-9.json` with the beam fixed at 400).

---

### Task 1: Measuring helpers

**Files:**

- Modify: `src/tracking/naming.ts`
- Test: `src/tracking/naming.test.ts`

**Interfaces:**

- Produces: `export function nameErrors(named: readonly Move[], key: readonly Move[]): number`. This is the edit distance (insert, delete, substitute; each costs 1) over whole move tokens.
- Produces: `export function firstTurn(moves: readonly Move[]): number`. This is the index of the first move whose letter is not `x`, `y` or `z`, or `moves.length` if there is none.

- [ ] **Step 1: Write the failing tests** in a new `describe("measuring names")`:
  - `nameErrors(parseMoves("R U R'"), parseMoves("R U R'"))` is `0`
  - `nameErrors(parseMoves("R U R'"), parseMoves("R U2 R'"))` is `1`
  - `nameErrors(parseMoves("M2 M2"), parseMoves("M2 M2 M2 M2"))` is `2`
  - `nameErrors([], parseMoves("R U"))` is `2`
  - `firstTurn(parseMoves("y x' R U"))` is `2`
  - `firstTurn(parseMoves("M' U"))` is `0`
  - `firstTurn(parseMoves("y y'"))` is `2`
- [ ] **Step 2:** Run `npx vitest run src/tracking/naming.test.ts -t "measuring names"`. Expected: FAIL, because `nameErrors` is not exported.
- [ ] **Step 3:** Implement both in `naming.ts`.
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Run `npm run check`, then commit `naming.ts` and `naming.test.ts`: "Measure a named list against an answer key, and find where a list starts".

### Task 2: One reader, a names command, and the baseline

**Files:**

- Modify: `src/tracking/reconstruct.ts` (add `camera?: Camera` to `reconstructSolve` options and pass it to `nameMoves`)
- Modify: `tools/training/labels.ts` (new `names` command)
- Modify: `tools/training/README.md` (document `names` and the re-read)
- Test: `src/tracking/reconstruct.test.ts`

**Interfaces:**

- Consumes: `nameErrors`, `firstTurn` (Task 1).
- Produces: `reconstructSolve(readings, scramble, { expectSolved?, startHold?, algorithms?, camera? })`.
- Produces the CLI `node clips/training/labels.mjs names <readings.json> [--camera <camera.json>] [--out <dir>]`, with `--out` defaulting to `clips/review`.
  - It writes `<out>/<name>.names.json`: `{ name, outcome, fit, moves: { move, at, sure }[] }`, where `moves` starts at `firstTurn`.
  - It writes `<out>/<name>.txt`: the moves from `firstTurn`, space-separated, one line. Unsure moves keep their plain name; the review video shows which ones are unsure.
  - It prints one JSON line `{ name, outcome, moves: n, edits, keyMoves }`. Here `edits = nameErrors(shown, key)` and `key = clip.moves.slice(firstTurn(clip.moves))`. When the clip has no key, `edits` and `keyMoves` are `null`.
- Produces re-read readings at `clips/readings/trained/<name>.json` for every clip with kept pictures. These are not committed.

- [ ] **Step 1: Write the failing test** in `reconstruct.test.ts`: "uses the camera it is given to name moves". Build a `tilted` camera exactly as the `learnCamera` test in `naming.test.ts` does, but turned by 1.2 rad, past naming's 40° refit limit. Simulate `"y R x U"` with `simulateMoves(…, { pauseMs: 400, camera: tilted })`. Then `expect(reconstructSolve(readings, "", { camera: tilted }).moves.map((m) => m.move)).toEqual(parseMoves("y R x U"))`.
- [ ] **Step 2:** Run `npx vitest run src/tracking/reconstruct.test.ts -t "camera it is given"`. Expected: FAIL, named with the default camera. If it passes, the tilt is not large enough to fool the default camera: raise it until it fails, and ledger the value.
- [ ] **Step 3:** Add the option. Add the `names` command to `labels.ts`. It uses `reconstructSolve` with `expectSolved: clip.endsSolved`, `startHold: clip.startHold`, `algorithms()`, and the camera from `--camera` (default `clips/readings/camera-60.json` when the file exists). Rebuild the bundle with `npx rolldown tools/training/labels.ts --file clips/training/labels.mjs --format esm --platform node`.
- [ ] **Step 4:** Run the Step 2 command. Expected: PASS.
- [ ] **Step 5:** Re-read every clip with the trained reader. For each `clips/training/crops/<name>.npz` with `<name>` in `new-1..new-15`, `new-5b`, `new-13b` and `routine-60`, run `clips/training/venv-gpu/Scripts/python -I tools/training/crops.py read clips/training/crops/<name>.npz clips/readings/<name>.json clips/readings/trained/<name>.json --reader clips/models/reader-acer-60.onnx --start <start>`. Take `<start>` from `clips/training/<name>.labels.json` field `start`. `slices.json` was already read with the trained reader, so copy it to `clips/readings/trained/slices.json`. Expected: 18 files written.
- [ ] **Step 6: Baseline.** Run `names` on all 19 trained readings with `--out clips/review/baseline`, then on the original-reader `clips/readings/new-9.json`. Expected: every line prints. Note that `new-9` may report `partial` with the plain beam (the widening exists for that). That run checks Review Focus 5: it prints and writes files without crashing. Record in the ledger, for each clip, the outcome and the moves count, plus `edits`/`keyMoves` for `slices`, `new-1` and `routine-60`. Any trained-reader clip that is not `full` is a ledger ruling: it stays in review, but its key cannot be exact.
- [ ] **Step 7:** Run `npm run check`, then commit `reconstruct.ts`, `reconstruct.test.ts`, `tools/training/labels.ts` and `tools/training/README.md`: "Name moves with a given camera; a names command that scores a named list against its answer key". Do not commit `clips/`.

### Task 3: Slice video and camera as fixtures

**Files:**

- Create: `src/fixtures/readings/slices.json` (copy of `clips/readings/slices.json`; its `moves` is the 28-move key)
- Create: `src/fixtures/readings/camera-60.json` (copy of `clips/readings/camera-60.json`: numbers only)
- Test: `src/tracking/naming.test.ts`

**Interfaces:**

- Consumes: `firstTurn` (Task 1), `findTurns`, `nameMoves`, `unpackClip`.
- Produces: the fixture imports `slices` and `camera60` that Task 4 tests use.

- [ ] **Step 1: Write the test** "names every move in the slice video":
  ```ts
  const clip = unpackClip(slices);
  const found = findTurns(clip.readings, clip.scramble, { expectSolved: clip.endsSolved });
  const moves = nameMoves(found.turns, clip.readings, { camera: camera60 as Camera, startHold: clip.startHold }).map(
    (m) => m.move,
  );
  expect(moves.slice(firstTurn(moves))).toEqual(clip.moves.slice(firstTurn(clip.moves)));
  ```
  Give it a 120_000 ms timeout. The key is `M2 M2 M2 M2 M2 M2 M' M M' M E' E E' E E' E S S' S S' S S' S2 S2 M2 M2 M2 M2`.
- [ ] **Step 2:** Run `npx vitest run src/tracking/naming.test.ts -t "slice video"`. Expected: FAIL. The received list lacks the last four `M2`s and has `B z2 F2 B` (or similar) where the second `S2` should be.
- [ ] **Step 3:** Commit nothing yet. This test stays red until Task 4 and is committed with it.

### Task 4: Naming that never cancels

**Files:**

- Modify: `src/tracking/naming.ts` (`nameMoves`, `settle`, constants)
- Test: `src/tracking/naming.test.ts`

**Interfaces:**

- Consumes: the fixtures from Task 3. `simulateMoves(made, { pauseMs })` from `./simulate`.
- Produces: `nameMoves` with the same signature and return type. Behaviour changes only as described below.

Each sub-step below is its own RED, GREEN, commit cycle. Write the listed tests first, run `npx vitest run src/tracking/naming.test.ts`, see them fail, change the code, see them and all older naming tests pass, run `npm run check`, then commit.

- [ ] **Step 1: Undo pairs stay.** Tests, using `namesOf(simulateMoves(made, { pauseMs: 400 }))` equal to `parseMoves(made)`:
  - `"R R' U"`
  - `"U U' R"`
  - `"M2 M2 U"`
  - `"R U y y' R"`
  - `"R y R' y' U"`

  Change: remove every cancel in naming. That covers the zero-quarters `pop` in the same-face merge, the zero-sum chain drop in `settle`, the undo-across-rotation drop (`ACROSS_ROTATION`), and the drop of rotation runs that return to their start hold. Commit: "Naming keeps a move and its undo as two moves".

- [ ] **Step 2: Half turns join only without a stop.** Tests:
  - Readings from `simulateMoves("U2", { pauseMs: 400 })` with turns `[{face:"U",quarters:1,at:500},{face:"U",quarters:1,at:580}]` name `["U2"]`. 500 ms is where `simulateMoves` puts the first move.
  - Readings from `simulateMoves("U U", { pauseMs: 300 })` with its own turns name `["U","U"]`.

  Change: replace `SAME_TURN = 70` with the joining rule. The default is a gap of 120 ms or less. The builder may add the readings' turning signal. Tune it on the slices key and record the value. Commit: "A half turn is one move only when the layer did not stop".

- [ ] **Step 3: Slow slices.** Tests:
  - With readings from `simulateMoves("M", { pauseMs: 400 })` and turns R q1 at 440 ms and L q3 at 840 ms, the name is `["M"]`.
  - The existing `"R L' U"` case still names `R L' U`.
  - Readings from `simulateMoves("R L'", { pauseMs: 400 })`, where the centres never move, name `["R","L'"]`.

  Change: widen the slice pairing window from `NEAR` (150 ms) to a slice window. The default is 600 ms; tune it. Clear pose evidence of an unchanged hold vetoes the slice. When the pose is unclear, the pair is a slice. Commit: "Opposite layers turning together over a slow slice are named as the slice".

- [ ] **Step 4: Rotations, tilts and the slice video.** Tests:
  - A tilt: readings of `simulateMoves("U R", { pauseMs: 400 })` with a 60 ms stretch between U and R replaced by frames that look like the `y` hold. Build that stretch with `simulateMoves("y", …)` readings. The names are `["U","R"]`.
  - A look: `"U y y' R"` with `pauseMs: 400` names `U y y' R`.
  - The Task 3 slice-video test now passes.

  Change: a hold change shorter than the tilt threshold (default 150 ms; tune it) that returns to the hold before it is not listed. Every other hold change is listed, marked unsure when `changeSure` fails. Tune Step 2, Step 3 and this threshold together until the slice-video test passes and every older naming test passes. Run `names` on `clips/readings/trained/{slices,new-1,routine-60}.json` and ledger edits before and after. Expected: slices 0. new-1 and routine-60 should be no worse than the Task 2 baseline. A worse score means a ledger ruling naming each extra move, and it is judged in the owner review. Commit, together with the Task 3 fixtures and test: "Every rotation is listed; quick wobbles are not rotations; the slice video is named move for move".

### Task 5: Review videos

**Files:**

- Create: `tools/training/review.py`
- Modify: `tools/training/README.md`

**Interfaces:**

- Consumes: `crops.pictures(path)` → `(at_ms, wide_bgr_image)`. `<name>.names.json` and the `start` field of `<name>.labels.json` (Task 2).
- Produces: the CLI `clips/training/venv-gpu/Scripts/python -I tools/training/review.py <crops.npz> <names.json> <out.mp4> [--start S] [--speed 0.5]`.
  - It writes an mp4 at 30 fps, with frames timed to play at `--speed` (default half speed).
  - Each frame is the kept picture scaled to 640 px tall, beside a panel showing:
    - the time in seconds,
    - the move list wrapped into lines, with the current move highlighted (the last move whose `at` ≤ the frame time, shifted by `start`),
    - unsure moves in a different colour,
    - each move's number.
  - The output goes to `clips/review/`, never committed.

- [ ] **Step 1:** Write `review.py` with the CLI above. A Python tool has no test harness in this repo. Verification is Steps 2 and 3.
- [ ] **Step 2:** Run `names` (Task 2, after Task 4) on all 18 trained readings into `clips/review/`, then `review.py` for each. Expected: 18 mp4 files and 18 `.txt` files in `clips/review/`.
- [ ] **Step 3:** Grab 3 frames from `clips/review/new-1.mp4` (start, middle, end) and look at them. Expected: the highlighted move is the one being made in the picture, and the times match the `.txt` order.
- [ ] **Step 4:** Commit `review.py` and `README.md`: "Review videos: the kept cube pictures with the named moves, for the owner to correct". Then **stop and hand over to the owner.** Tell them:
  - where the videos and `.txt` files are,
  - to fix each `.txt` in place (a plain move list, from the first turn),
  - that unsure moves are shown in the second colour.

### Task 6: Owner corrections become answer keys

This task runs after the owner returns the corrected `.txt` files.

**Files:**

- Modify: `tools/training/labels.ts` (new `key` command)
- Create: `src/fixtures/readings/<name>.json` for each clean solve (trained-reader readings with the key)
- Test: `src/tracking/naming.test.ts`

**Interfaces:**

- Consumes: `firstTurn`, `nameErrors`, the `names` output, and the owner's `.txt` files.
- Produces the CLI `node clips/training/labels.mjs key <readings.json> <corrected.txt>`. It sets the readings file's `moves` to the leading rotations the namer found before the first turn, followed by the corrected list, so `knownTurns` and `turnsByCentre` still line up with `startHold`. It then reports whether the found turns can produce the key: `turnErrors(found.turns, knownTurns(clip))` is `0`.

- [ ] **Step 1:** Add `key` and rebuild `labels.mjs`. Run it on all 18 corrected files, writing into `clips/readings/trained/`. Expected: 18 lines. Ledger each solve as clean (turn errors 0) or as a search miss. Search misses go into the build log and back to the owner. They are not fixtures.
- [ ] **Step 2: Write the failing test** "names every clean solve move for move". Use `it.each` over the clean fixtures, with the same body as the Task 3 test and a 120_000 ms timeout each. Copy the clean trained readings into `src/fixtures/readings/`. Run `npx vitest run src/tracking/naming.test.ts -t "clean solve"`. Expected: the solves whose names already match pass; the others fail with their differences.
- [ ] **Step 3:** Second tuning pass. Group the failing differences by pattern (joining, slow slice, tilt, other) and adjust only the Task 4 thresholds and rules. Every change keeps the slice-video test and all older tests green. When a difference cannot be fixed without breaking another key, the solve stays out of the `it.each` list, and that is a ledger ruling naming the difference.
- [ ] **Step 4:** Run `npm run check`. Expected: PASS.
- [ ] **Step 5:** Update `docs/research/cube-tracking.md` with a new section, "Every move counts (2026-12-2x)": thresholds, edits before and after per key, search misses. Run Prettier on it. Commit the fixtures, test, `labels.ts`, README and doc: "Answer keys from the owner's review; naming matches N of 18 solves move for move".
