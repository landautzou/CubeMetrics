# Spec: reconstructing a solve's moves from video (implementation)

Status: written 2026-12-19 for implementation. It covers milestone 2 of [cube-tracking.md](cube-tracking.md), plus training the sticker reader on the owner's own solves. The evidence is in [../research/cube-tracking.md](../research/cube-tracking.md), sections 10 and 11. The task breakdown is in [the plan](../superpowers/plans/2026-12-18-cube-move-search.md), which will be brought in line with this spec before building starts.

## Problem Statement

The owner solves an ordinary 3x3 in front of a webcam and wants to see every move afterwards, as a smart cube would record them: face turns, wide moves, slices and whole-cube rotations, each with its time. Writing the moves down by hand does not work: both of the owner's hand-written lists had slips, and neither one solved its scramble.

An experiment showed the moves can be recovered from the video. Both of the owner's recorded solves came out exactly. But that came from one-off scripts outside the app, tuned on the same clips, with a reader trained only on rendered cubes. It reads 66 to 76% of stickers right, it misses quick wide moves and slices, and its settings are fragile. The owner also wants the result trustworthy enough to analyse how they solve, which means it must say when it is unsure instead of guessing.

## Solution

The app gains a reconstruction engine with no screens yet. Given the sticker readings of a solve and its scramble, it returns the moves as they were made, in the owner's notation, each with a time and a "sure" flag, or it says it could not reconstruct the solve.

- **Every solve ends solved.** The engine works from both ends, the scramble and the solved cube, and only accepts moves that join them and fit the video.
- **Which faces turned is found first,** with faces named by their centre colours, so how the cube is held does not matter at this stage.
- **Then each move is named.** The engine follows how the cube is held across the whole solve, using a camera viewpoint learned once. A face turn made while the centres move becomes a wide move or a slice. Otherwise the centres moving is a rotation.
- **J Perm's OLL and PLL algorithms settle close calls,** since the owner learned their algorithms from J Perm. A known algorithm can choose between names that leave the cube the same, such as `r' U r` and `L' F L`. It never changes which layers turned.
- **The reader improves with each solve.** Every solve recovered exactly labels its own frames. Those labels train the sticker reader on the owner's own cube, light and camera, and a clip that was never used for training checks the result.
- **The camera moves.** The owner will put a 60 fps webcam to one side, so a third face shows. Readings from the current camera stay as tests; new clips come from the new position.

## User Stories

1. As the owner, I want the moves of a recorded solve worked out from its video and scramble, so that I can analyse a solve without a smart cube.
2. As the owner, I want face turns written as I made them (`R`, `U'`, `F2`), so that the record reads like my own notation.
3. As the owner, I want wide moves kept as wide moves (`r`, `u'`), so that my algorithms appear as I execute them.
4. As the owner, I want slice moves kept as slices (`M`, `E2`, `S'`), so that `M` is never rewritten as `R L' x'`.
5. As the owner, I want whole-cube rotations recorded (`x`, `y'`, `z2`), so that I can see where I regripped or turned the cube.
6. As the owner, I want moves written from my side of the cube, not the camera's, so that the record matches what I did with my hands.
7. As the owner, I want each move timed from the start of the solve, so that later analysis can find pauses and turning speed.
8. As the owner, I want every move marked as sure or unsure, so that I know which ones to check.
9. As the owner, I want a solve the engine cannot follow to say "could not reconstruct" instead of showing a forced answer, so that I never study a wrong solve as if it were right.
10. As the owner, I want a solve that the engine follows only part of the way to keep the part it is sure of and say where it lost track, so that a long solve is not thrown away for one bad moment.
11. As the owner, I want a wrong scramble to be reported as not fitting, so that a copy-paste mistake does not produce a fake reconstruction.
12. As the owner, I want scrambles accepted as I paste them, with curly apostrophes, line breaks, double spaces or `Rw`, so that I do not have to clean them up.
13. As the owner, I want an unreadable move in a scramble refused with the exact part that is wrong, so that I can fix it quickly.
14. As the owner, I want the engine to cope with my cube leaving the picture for a moment, so that one bad second does not ruin the rest.
15. As the owner, I want it to cope with dropped frames, so that a webcam hiccup does not break the reconstruction.
16. As the owner, I want it to invent no turns while I hold the cube still, so that inspection and pauses show as pauses.
17. As the owner, I want a quick double flick such as `U U` or a quick `U2` recorded correctly, so that the move count is right.
18. As the owner, I want my J Perm algorithms recognised when the video cannot decide between names that look alike, so that `Ja` shows as `x R2 F R F' R U2 r' U r U2` and not as an equivalent string of face turns.
19. As the owner, I want an algorithm match never to override what the video clearly shows, so that a mistake or a variation I made is recorded as I made it.
20. As the owner, I want the camera's viewpoint learned once and reused, so that the engine does not confuse which side of the cube I am facing.
21. As the owner, I want it to work at 60 fps from my new camera position, so that the better footage makes it more accurate.
22. As the owner, I want my existing 30 fps clips to keep working as tests, so that nothing that works now breaks.
23. As the owner, I want the sticker reader trained on my own solves, so that it learns my cube's colours, my light and my hands.
24. As the owner, I want every solve the engine recovers exactly to become training data automatically, so that I never label anything by hand.
25. As the owner, I want a solve held back from training and used to judge each new reader, so that I know the improvement is real.
26. As the owner, I want a new reader used only if it does better on the held-back solve, so that training can never make things worse.
27. As the owner, I want the readings of my clips stored in the public repository, with no video or images, so that the tests run anywhere without exposing footage of me.
28. As the owner, I want the clips and the trained model kept on my own computer, so that nothing of me is published.
29. As the owner, I want a clear list of which clips to record and how, so that I can give the training and the tests what they need.
30. As the owner, I want to record those clips with the app's own camera feature and Save button, so that each clip comes with its scramble and timing.
31. As the owner, I want a report per clip of how many moves were recovered, how many were sure, and where it lost track, so that I can tell whether it is good enough to rely on.
32. As the owner, I want a solve that stops short of solved, for example a cut-off video, never reported as complete, so that a partial clip is clearly marked.
33. As the owner, I want timing never to depend on this engine, so that the timer behaves exactly as it does today.
34. As a developer, I want the engine to be pure logic with no browser or screen code, so that it can be tested quickly on recorded readings.
35. As a developer, I want one entry point from readings and scramble to named moves, so that the later screens and the live mode use the same thing the tests check.
36. As a developer, I want every move checked against cubing.js, so that the cube model cannot drift from the standard.
37. As a developer, I want simulated readings with known moves and noise, so that edge cases can be tested without new footage.
38. As a developer, I want one set of engine settings for all clips, so that the results are not the product of tuning per clip.
39. As a developer, I want each step reviewed before the next one starts, so that a mistake does not spread through later steps.

## Implementation Decisions

**Cube model**

- The cube model grows from "scramble to stickers" into a model that makes any of the 54 moves: 18 face turns, 9 slices, 18 wide moves and 9 rotations. It works on the same 54-sticker string as today.
- It parses move text as people paste it and names the part it cannot read. The scramble reader keeps accepting only the 18 face turns.
- It can re-hold a cube so every centre is on its own face, which is how "the same position, held differently" is compared.

**Readings**

- A reading is one frame: for each of the six faces named by centre colour, the chance that it is visible, and for each of its nine stickers the chances of the six colours and of "hidden"; plus the reader's 3x3 orientation; plus the frame's time.
- Recorded readings are stored as compact files: one byte per number, base64, with the clip's scramble, its start hold and its checked moves. They contain no pixels. These go in the repository; videos and images never do.
- Readings are made by an offline script outside the app. It looks for the cube in tiles, follows it, and reads each frame three times, tilted by -20, 0 and 20 degrees, averaging the results. This was measured to make the search more robust at a third of the cost of eight views.
- A new domain folder holds the readings, the search and the naming, under the existing layering rule.

**Which faces turned**

- A beam search over cube states, frame by frame, with faces named by centre colour, so whole-cube rotations are invisible to it.
- Each face's evidence is robust: a whole face misread costs a fixed amount at most. Frames that repeat the previous reading count less, so holding still cannot make a misreading look certain.
- It runs forwards from the scramble and backwards from solved. The answer is the best join of the two. With no join, the answer is partial up to where the forward run stays good; with too poor a fit, it is "could not reconstruct".
- One set of settings for every clip. The prototype's starting point was a beam of 400 states, misread-face weight 0.4, per-frame trust 0.4, turn cost 6 and same-face cost 2.

**Names**

- A second step follows which of the 24 ways the cube is held, across the whole solve, with the Viterbi algorithm. Evidence comes from which centres are visible and from the reader's orientation measured against a fixed camera viewpoint. Changing hold costs a fixed amount per quarter turn. The prototype found all 7 rotations of the two solves this way, with none invented, using weight 0.3 and change cost 12.
- The camera viewpoint is learned once per camera position and stored, then refined per clip by at most 40 degrees. Learning it fresh per clip settled on a wrong viewpoint in one clip.
- A hold change within 150 ms of a turn on the same axis makes that turn a wide move (one outer layer) or a slice (two opposite layers). Any other hold change is a rotation of its own.
- When the video cannot choose between names that leave the cube the same, a known algorithm decides, and the move is marked unsure.
- Naming never changes the cube's state. The named moves applied to the scramble still end solved.

**Algorithms**

- The algorithm list holds J Perm's 57 OLL and 21 PLL cases and his 2-look OLL and PLL, as listed on jperm.net. It is used only as a hint for naming. J Perm publishes no F2L list, so F2L names come from the video alone.
- The site says "© 2026 J Perm" and gives no licence. So the list is fetched by a script onto the owner's computer and kept out of the public repository, with credit to J Perm wherever it is shown. Tests in the repository use a handful of well-known algorithms written into the tests.

**Training the reader**

- An offline pipeline, outside the app, trains a copy of the reader on the owner's frames. Labels come from exact reconstructions: the known cube state at each frame, how the cube is held at that frame, and which stickers the original reader saw.
- Only frames from exactly recovered solves, away from turns, are used, so labels are not wrong.
- One solve is held back from all training and tuning. A new reader replaces the old one only if the held-back solve's sticker accuracy and move recovery both improve. This choice is recorded with the numbers.
- The trained model and the clips stay on the owner's computer.
- cubevision's v7 models (Apache-2.0) are the starting point. No code from magic-stew (no licence) or cubed-core (AGPL).

**Camera and clips**

- The owner will move the webcam to one side, so that it sees the top, back and one side, and switch to 60 fps. Settings from the 30 fps clips are the starting point and are checked on 60 fps clips, not assumed.
- Clips are recorded in the app: start the camera, solve with the app's scramble, press Save, then download the video from the solve's popup. The scramble and timing come with the solve.
- Requested clips from the new position: 15 normal solves, one of them held back for judging; and one routine from solved, with `r r' u u' M M' E E' S S' x x' y y' z z'` and a short pause between each move.

**Interface the rest of the app will use**

- One entry point: readings and scramble in, a reconstruction out. The reconstruction is either complete, partial up to a time, or not reconstructed. It carries the named moves, each with its time and sure flag.

```ts
type Outcome = { kind: "full" } | { kind: "partial"; until: number } | { kind: "noFit" };
interface NamedMove {
  move: Move;
  at: number;
  sure: boolean;
}
interface Reconstruction {
  moves: NamedMove[];
  outcome: Outcome;
  fit: number;
}
```

(Built as `reconstructSolve` in the tracking folder, 2026-12-19.)

**Process**

- Built in this session, one step at a time. Each step gets a fresh reviewer before the next starts, then the whole branch gets a final review.
- If any stop rule in the plan triggers, work stops and the numbers are reported. No per-clip settings, and no loosened tests.

## Testing Decisions

- **A good test checks what the owner would see:** given readings and a scramble, the moves that come out, their names, times and sure flags, and whether the result is complete, partial or not reconstructed. Tests do not check beam contents, scores or other internal steps.
- **The main seam is the single entry point,** from readings and scramble to a reconstruction. Nearly all tests go through it, on recorded and simulated readings. The later screens and live mode will use the same entry point.
- **The cube model is tested against cubing.js,** move by move, as the existing scramble oracle test already does for face turns. Hand-checked cases cover the equivalences: `r` with `L x`, `M` with `R L' x'`, `E` with `U D' y'`, `S` with `F' B z`.
- **Recorded clips are the go or stop test:** both solves recovered turn for turn, and the routine exactly. At least 90% of all names must match the checked lists, with wide moves, slices and rotations reported separately because they are few. These run in the normal test run, on readings stored in the repository.
- **Simulated readings cover the edge cases:** noise, hidden faces, misreadings that last several frames, holding still for ten seconds, a quarter of a second without frames, a cut-off video, a wrong scramble, quick double flicks, and wide moves, slices and rotations named as made.
- **Settings are checked for robustness:** each setting 25% up and down must keep both solves exact in at least 8 of 10 runs. The table goes in the research note.
- **The reader training is judged by script, not by the test run,** on the held-back solve: stickers right, move errors and names right, before and after.
- **Prior art:** the scramble oracle test and the scramble tests, which compare sticker strings; the saved-data tests, which check that bad stored data is refused; the lint plugin's tests for a new domain folder.

## Out of Scope

- Any screen: the 3D cube, the replay, the menu box for pasting a scramble, saving moves with a solve. These are milestone 3.
- Live tracking from the webcam during a solve. That is milestone 4.
- Running the reader in the browser, and the `mediabunny` and `onnxruntime-web` dependencies.
- Phase splits (cross, F2L, OLL, PLL), turning-speed statistics and coaching.
- F2L algorithm names.
- Puzzles other than 3x3, and solves that do not end solved.
- Publishing the trained model, the clips, or J Perm's list.

## Further Notes

- **Decisions made for the owner to check:** J Perm's list stays off the public repository; the trained model stays local; 15 solves plus one routine are requested; a new reader is adopted only if it beats the old one on the held-back solve.
- **Biggest risk:** the gains from the moved camera, 60 fps and training are expected but not yet measured. The current results come from two solves, with settings chosen on the same clips.
- **Data:** cubed-data-v1 (CC BY-SA) is not used for training in this spec, so the share-alike question does not arise.
- **No issue tracker is set up for this repository,** so this spec lives with the others in `docs/specs/`.
