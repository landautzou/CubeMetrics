# Instant solve analysis: design

## Why

The project makes an ordinary 3x3 act like a smart cube using one webcam. Right after a solve, the owner wants to see the exact moves, which parts were good or bad, and how to improve. Today the moves come from a Python reader run by hand on a saved video. That takes minutes and happens outside the app. This design moves the whole pipeline into the browser so the analysis is ready about 2 seconds after the timer stops.

## Goals

- Read the cube from the camera while the owner solves, in Brave (their default browser) or any Chromium browser with WebGPU.
- When the timer stops, show the timed move list, the CFOP steps, and the cases within about 2 seconds.
- Show the analysis under the solve's saved video, synced to it.
- Per step, show a row in the owner's format, `PLL T perm look: 0.9 | turn: 1.80`, and beneath it a row labelled average, `look: 0.9, turn 1.6`.
- Number OLL cases and name PLL cases from the cube position. Split two-look OLL and PLL into their parts, each with its own look and turn.
- When a two-look OLL solved a case the owner has also solved in one look, show the one-look average beside it.
- For OLL and F2L cases, show the moves the owner made and the J Perm algorithm for the case, with an animated cube so the owner never has to read notation.
- Keep storage small: about 2 KB per solve.

## Non-goals

- Showing moves on screen during the solve. The engine makes it possible later.
- Missed opportunities, such as a better pair order or a one-look OLL the owner could have used.
- Finger tracking and correcting moves inside the app.
- Comparing whole sessions or averages of several solves.

## Anti-goals

- A local helper program or server. The owner accepts one only if it is instant, and the browser already is.
- Committing video, images, models, the J Perm list, or anything under clips/.
- Hard-coding the owner's habits, such as never using wide d or u moves. Habits come from their corrected solves.

## Constraints

- No code from magic-stew (no licence) or cubed-core (AGPL). cubiq.coach is not accessed.
- No comments in src/ or lint/. `npm run check` passes after every change.
- The reader and detector models and the J Perm list are picked once by the owner and kept in browser storage, never fetched from a server and never committed.
- Work lands on the branch cube-move-search. Nothing is pushed or merged to main without asking.

## Measured feasibility

All numbers are from the owner's laptop on 2026-12-22, NVIDIA Lovelace GPU, onnxruntime-web 1.31.1 with WebGPU.

| What                                                              | Result                                                                             | Runs   |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ------ |
| Reader, 3 views per call, Brave                                   | 29.6 to 30.6 ms                                                                    | 3      |
| Reader, 24 views per call (8 frames × 3 tilts), Brave             | 67.6 to 68.9 ms                                                                    | 3      |
| Detector, 8 frames per call, Brave                                | 25.2 to 30.2 ms                                                                    | 3      |
| Reader, 3 views per call, Edge with the high-performance flag     | 31.3 ms                                                                            | 1      |
| Forward-only turn search, 15 solves, Node                         | matched the two-way search on 13 of 15; it took 0.15 s per second of solve         | 1 each |
| Forward search plus a backward pass over the last 10 s, 15 solves | matched the two-way search on 15 of 15, with 1.43 to 1.62 s of work after the stop | 1 each |
| Naming plus step finding, 4 keyed solves                          | 79 to 148 ms                                                                       | 3 each |

Eight frames at 60 fps span 133 ms of video and cost about 94 ms of GPU time, so reading keeps up with about 30% to spare. Brave reached the NVIDIA GPU without any Windows setting. Its fingerprint protection sometimes hides the adapter name, so the app checks speed, not the adapter name.

The two solves the forward search got wrong went wrong 5.2 s and 7.5 s before the end. That is why the backward pass covers the last 10 s.

## Approaches

1. **Read while solving (chosen).** A worker reads camera frames in batches of 8 on the GPU, and a second worker runs the forward turn search as readings arrive. At the stop, a backward search over the last 10 s joins the forward one, then naming, steps, and cases run. Total wait after the stop is about 1.6 s, measured in Node.
2. **Read right after the stop.** The same reader goes through the recorded video. A 22 s solve takes about 15 s. Simpler, but not instant. It stays as the path for uploaded videos.
3. **Local Python helper.** Rejected by the owner unless instant. It also needs a second program to install and run.

The owner chose approach 1 on 2026-12-22.

## How it works

### Data the app keeps

```ts
type CaseKey = string;

interface StepRecord {
  name: StepName;
  start: number;
  first: number;
  end: number;
  case: CaseKey | null;
  whole: CaseKey | null;
}

interface AnalysisRecord {
  id: number;
  solveStart: number;
  inspectionStart: number | null;
  ms: number;
  penalty: Penalty;
  videoStart: number | null;
  outcome: "full" | "partial" | "noFit" | "none";
  colour: Face | null;
  moves: MoveEvent[];
  steps: StepRecord[];
}
```

- All times are milliseconds after `solveStart`.
- `CaseKey` is a short label: `OLL 27`, `PLL T`, `EO line`, `OCLL 26`, `CPLL adjacent`, `F2L 12`.
- `whole` is set only on the first part of a two-look OLL or PLL. It holds the one-look case of the position, so the two-look time can be compared with one-look solves of the same case.
- `videoStart` is the solve-clock time of the video's first frame, so the graph and the video line up.
- The existing `phases` field, which is always empty today, is replaced by `steps`. Old records load with no steps.
- Look is `first - start`. Turn is `end - first`. Both are worked out when shown, not stored.
- Averages are worked out from the stored records when the analysis opens. Nothing is stored twice.
- Per-frame readings live only in memory during the solve and are dropped once the record is saved.

### Reading during the solve

- Reading begins when the timer is armed and ends half a second after the stop, so a stop right after the last turn still sees that turn. The owner chose this on 2026-12-22 and accepts the extra half second of waiting. Measured on the 6 solves with answer keys: 350 ms or more past the last turn found every turn; 250 ms lost 1 or 2 turns on 3 of them.
- The detector follows the cube the way record.py does: a search over tiles until the cube is found, then a crop around the last box. One known box serves a whole batch of 8 frames.
- Each frame gives 3 tilted views (-20, 0 and 20 degrees). The reader output is combined into one `Reading` exactly as record.py's `combine` does.
- Batches of 8 frames go to the GPU in one call each for the detector and the reader.
- The owner's trained reader is re-exported with a dynamic batch size. Today it only takes 3 views at a time.

### Finding the turns

- The forward beam search takes one reading at a time, so it keeps up during the solve.
- At the stop, a backward search runs over the last 10 s of readings, starting from solved, and joins the forward search at the best shared state.
- The offline tools use the same code, so the app and the tools cannot drift apart.

### Naming, steps, and cases

- Naming uses the owner's habits (the layers they are known to use) and camera, from a small habits file made from their answer keys by the training tools.
- The step finder already finds cross, pairs, optional edges, OLL, optional corners, and PLL.
- Case recognition looks at the cube before each last-layer step and before each pair. A committed table maps each pattern to its number or name. A tool builds the table from the owner's local J Perm list. The table holds only patterns, numbers and names, which are standard cubing facts, and no algorithms.

### What the owner sees

- The analysis sits under the saved video in the solve's window.
- A speed line shows turns per second over time, with a coloured band per step, a tick per move, and a playhead that follows the video. Clicking the graph moves the video there.
- One row per step in the owner's format, with the average row beneath it.
- For OLL and F2L steps, the owner's moves and the J Perm algorithm appear with an animated cube from the `cubing` library the app already uses.

### One-time setup

- The owner picks the reader model, the detector model, the J Perm list, and the habits file once. The app keeps them in browser storage.
- The app times the reader on the GPU at setup. If it cannot keep up with 60 fps, it says so and names the Windows setting: Settings, System, Display, Graphics, then set the browser to High performance.

## Left to the builder

- How frames reach the worker (MediaStreamTrackProcessor or another way), provided the timestamps line up with the video within one frame.
- How the crop is drawn, provided the browser readings give the same turns as the Python readings on the four keyed solves.
- The colours, sizes, and layout of the graph, within the description above.
