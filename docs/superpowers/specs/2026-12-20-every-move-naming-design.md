# Every move counts: naming design

Date: 2026-12-20. Branch: `cube-move-search`. Step 1 of the roadmap
(naming, single command, upload page, CFOP steps, TPS graph and 3D replay,
live).

## Why

The tracker should work like a smart cube: the move list is an exact record
of what the solver's hands did. Later steps (TPS graph, CFOP step split,
3D replay) are built on that list, so a missing or invented move there
spoils everything after it.

## What is wrong today

The face-turn search (`findTurns`) already finds every layer turn. In the
slice test video it found all 58 face turns behind the 28 moves, including
the last four `M2`s. The moves are lost afterwards, in naming:

- `nameMoves` joins same-face turns within 70 ms and drops them if they
  add up to nothing.
- `settle` cancels same-face chains within 1 s that add up to nothing,
  drops a turn and its undo on either side of a rotation (400 ms), and
  drops runs of rotations that come back to the hold they started in.
- The second `S2` of the slice video was found as two quarter turns 80 ms
  apart (`B F'`, `B F'`). They were not joined into a half turn, so it was
  named `B z2 F2 B`.
- Slow slices (about 0.8 s) show as two outer turns about 0.4 s apart. That
  is outside the 150 ms pairing window, so they come out as `R L'` plus a
  rotation.

`tidyTurns` (search.ts) also cancels, but it is used for comparing and
for the search's own bookkeeping. It stays as it is. Naming stops relying
on it.

## The owner's rules

These are decided and are not up to the builder:

1. **Every move made is listed**, including one that undoes the move
   before it. `R R'` is two moves, and so is `M2 M2`.
2. **Every rotation is listed**, including one that is undone straight
   away. `y y'` from looking at the back is two moves. A tilt or regrip of
   less than a quarter turn of the whole cube is not a rotation.
3. **Opposite outer layers turning together form a slice**, never `R L'`.
   The owner almost never turns opposite faces at the same time. This
   applies to `M`, `E` and `S`.
4. **A half turn done in one motion is one move** (`U2`). Two quarter
   turns with a visible stop between them are two moves (`U U`).
5. **Where the list starts:** without the timer, at the first layer turn.
   Rotations before it are left out. (With the timer it starts when the
   timer starts. That comes with the timer pairing later, not in this
   step.)
6. Wide moves stay wide moves and slices stay slices (decided earlier).

## Approaches considered

- **A. Rewrite the naming step so it never cancels (chosen).** Work from
  the raw turns the search finds. Pair, join and name them by the rules
  above. A doubtful move is marked unsure, never dropped. This is a small,
  contained change, and the slow search does not need to run again. Its
  weak point is that it needs timing thresholds, which are tuned on
  answer keys.
- B. The search looks for slices, wide moves and rotations directly. This
  would make an already slow search (up to about 2 minutes per solve)
  several times slower, and it touches the part that works.
- C. Learn names from checked solves. This needs dozens of checked solves
  before it beats rules. It is a later option once answer keys pile up.

## Design

Naming (`nameMoves` and `settle` in `src/tracking/naming.ts`) changes as
follows:

- **No cancelling anywhere in naming.** Every raw turn ends up in exactly
  one named move. Where the old code dropped a pair because it looked like
  a glitch, the new code keeps both moves and may mark them unsure. Being
  wrong costs one extra unsure move the owner can see, not a hidden
  missing one.
- **Joining:** same-face turns in the same direction become one half turn
  only when no stop is seen between them. The present 70 ms window is too
  tight, since the real `S2` was 80 ms apart. Separate `M2`s 290 ms apart
  must stay separate. The builder picks the rule (a time gap, the reader's
  "turning" signal, or both) and tunes it on the answer keys.
- **Slices:** a turn of one outer face and a turn of the opposite face the
  other way round, close in time with nothing on another axis between
  them, is a slice. This also holds for slow slices: the window grows from
  150 ms to cover a slow slice (at least 0.5 s, tuned). A slice moves the
  centres and an `R L'` does not, so the pose decides when it is clear.
  When the pose is unclear (weak or missing evidence), the pair is named a
  slice, following rule 3. _(Builder's call: real `R L'` with a clearly
  unchanged hold stays `R L'`, so the existing "R L' U" test keeps its
  answer.)_
- **Rotations:** each change of hold by a quarter turn or more is listed,
  including one that comes back. A brief switch to a neighbouring hold and
  straight back, too short to be a real look, is a tilt (rule 2) and is
  not listed. A real look-and-return holds the new hold for a moment. A
  hold change that is long enough but weak in evidence is listed and
  marked unsure. The "too short" threshold is tuned on the answer keys and
  the review. _(Builder's call.)_
- **Start:** moves before the first layer turn are left out of the list.
  The first move kept may still be a rotation when it has a layer turn in
  it, such as a slice.
- Everything else stays: the J Perm algorithm hints, the learned camera,
  the `sure` flag, and the rule that naming never changes the cube (the
  named list applied to the start must give the same cube as the raw
  turns).

`labels.ts` skips training frames near quick undo pairs. That only
affects which pictures are used for training, not the move list, so it
stays as it is.

## Checking

**One reader first.** _(Builder's call.)_ Before tuning, re-read every
clip with the trained reader (`clips/models/reader-acer-60.onnx`). Use
`crops.py read` on the kept pictures, since the solve videos are deleted.
Then measure "today" again on those readings. Older readings files were
written with the original reader, and thresholds tuned on one reader's
timings should not be judged on another's. The trained reader saw these
solves in training. That is fine for tuning naming timings.

**Answer keys in the repo.** Sticker readings only: never video or
images. A key is the `moves` field of the clip's readings file.

| Clip                          | Moves | Today (original reader)                                     | Key status                                                                                    |
| ----------------------------- | ----- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `slices` (slice test video)   | 28    | 24 right; misses the 4 last `M2`s, misnames the second `S2` | final: written by the owner under the new rules                                               |
| `new-1` (solve 1, new camera) | 59    | exact                                                       | confirmed before the new rules: re-checked in the review                                      |
| `routine-60` (5-line routine) | 88    | 16 edits needed                                             | the routine as performed (`M` lines fixed), but regrips not checked: re-checked in the review |

The slices key is added as a fixture under `src/fixtures/readings/` at
once, with a test that the named list matches it exactly. new-1 and
routine-60 go through the owner review like the other solves (so 18
review videos in all). They become exact-match fixtures once their keys
are final. Every listed move counts in the comparison, sure or unsure.
_(Builder's call.)_ All existing naming tests keep passing. That includes
"never changes the cube", and those tests may need updating only where
they assumed cancelling.

**When a correction needs different layer turns.** _(Builder's call.)_
Naming cannot add or remove a layer turn the search found, and changing
the search is not part of this step. A solve whose corrected list the
found turns cannot produce is recorded in the build log as a search miss.
It is left out of the exact-match fixtures and brought back to the owner
as input for a later search step. "Clean" fixtures means every solve
whose corrected list the found turns can produce.

**Owner review of the other 16 solves.** The videos were deleted, but the
kept cube pictures (`clips/training/crops/*.npz`, 320 px, cube only, never
committed) are enough to watch. A tool writes one review video per solve:

- the cube pictures,
- the move list with the current move highlighted,
- the time,
- half speed.

Next to each video goes a text file holding the move list. The owner fixes
the text file. Each corrected list goes into that solve's readings file as
its answer key, and the clean ones become fixtures and tests too. Review
videos and text files live under `clips/review/` (ignored by git).

Order of work: naming fix against the three keys, then the review videos,
then the owner's corrections, then a second tuning pass if the corrections
show new patterns.

## Non-goals

- Speed. Today a 22 s video takes about 1 minute to read on the GPU, plus
  20 s to 1 minute of search. Making that faster belongs to the single
  command / upload steps and to live tracking.
- Retraining the reader, or changing the search.
- Timer pairing, CFOP steps, the TPS graph and the 3D replay.

## Anti-goals

- A move list that looks tidy because real moves were dropped.
- Naming that changes which layers turned, so the cube no longer matches.

## Left to the builder

- Exact thresholds (stop between quarter turns, slow-slice window, too-short
  rotation), tuned on the keys and recorded in the build log.
- How the review video is drawn, and the text file format, as long as the
  owner can edit a plain move list.
- Code structure inside `naming.ts`.
