# Cube Move Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn recorded sticker readings of a solve into its moves, with wide and slice moves named as they were made, and say so when the result is not trustworthy.

**Architecture:** Pure TypeScript, no app screens. A cube that can make any move lives in `src/cube/`. A new domain folder `src/tracking/` holds the reading type, a search for which faces turned (faces named by centre colour, so rotations do not matter), and a second step that follows how the cube is held to name each move. It is tested on simulated readings and on readings recorded from the owner's three clips.

**Tech Stack:** TypeScript 7, vitest, cubing.js as a test oracle only. One offline Python script records readings (OpenCV, ONNX Runtime, cubevision v7).

**Spec:** [docs/specs/cube-move-reconstruction.md](../../specs/cube-move-reconstruction.md), the implementation spec, which is binding; it implements milestone 2 of [docs/specs/cube-tracking.md](../../specs/cube-tracking.md). Milestones 3 (files in the app) and 4 (live) get their own plans, because what they can promise depends on the results here.

**Working reference:** `clips/spike/beam.py` (git-ignored, on this machine) is the experiment that recovered both solves. Task 3 ports it. It is our own code.

## Global Constraints

- No new npm dependencies in this plan. `mediabunny` and `onnxruntime-web` belong to milestone 3.
- No code from magic-stew (no licence) or cubed-core (AGPL).
- No comments in `src/` or `lint/`. Domain folders import only domain folders.
- cubing.js is imported in `src/` only by tests.
- Wide moves (`r`), slice moves (`M`) and rotations (`x`, `y`, `z`) keep their own names.
- `scrambleToFacelets` keeps its strict input: only the 18 face turns.
- Moves are written from the solver's side.
- Saved move times are milliseconds since the solve started. This plan saves nothing; its times count from the first frame.
- An honest "lost track here" beats a confident wrong answer.
- The clips stay out of git. The repo is public: fixtures may hold sticker probabilities, scrambles, times and moves, and never pictures.
- `npm run check` passes at the end of every task.
- J Perm's algorithm list is fetched onto the owner's computer and never committed. Tests use a few well-known algorithms written into the tests.
- Never commit video, images, the trained model or anything under `clips/`.
- Every solve ends solved. `expectSolved: false` exists only for the routine clip and for tests.
- Each task is reviewed by a fresh reviewer before the next task starts.

## Review Focus

1. **The video stops before the cube is solved, or the marked end is too early.** The result must say it could not reconstruct the solve, not force an ending. Test in Task 4.
2. **The wrong scramble was pasted.** The result must say it does not fit, not return moves as if they were right. Test in Task 4.
3. **The cube leaves the picture, or frames are dropped for a quarter of a second.** The search must carry on afterwards. Test in Task 3.
4. **The cube is held still for several seconds.** No turns may be invented. This is how the routine clip failed in the experiment. Test in Task 3.
5. **A scramble pasted with curly apostrophes, line breaks or double spaces.** It must be read as intended. Test in Task 1.

## File Structure

| File                                                 | Responsibility                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------- |
| `src/cube/moves.ts` (new)                            | Move names, parsing, and what each move does to the 54 stickers   |
| `src/cube/cube.ts` (changed)                         | `scrambleToFacelets` uses `moves.ts`                              |
| `src/tracking/readings.ts` (new)                     | The reading type and unpacking of recorded readings               |
| `src/tracking/simulate.ts` (new)                     | Makes readings from a known solve, for tests                      |
| `src/tracking/search.ts` (new)                       | Which faces turned, and when                                      |
| `src/tracking/reconstruct.ts` (new)                  | Runs both directions, joins them, decides full, partial or no fit |
| `src/tracking/naming.ts` (new)                       | Names each move from how the cube is held                         |
| `src/tracking/clips.test.ts` (new)                   | The go or stop test on the three recorded clips                   |
| `src/fixtures/readings/*.json` (new)                 | Readings, scramble and checked moves per clip                     |
| `tools/readings/record.py`, `requirements.txt` (new) | Records a clip's readings                                         |
| `lint/cubemetrics.ts`, `README.md` (changed)         | `tracking` joins the domain folders                               |

---

### Task 1: A cube that can make any move

**Files:**

- Create: `src/cube/moves.ts`
- Modify: `src/cube/cube.ts`
- Test: `src/cube/moves.test.ts`, `src/cube/cube.oracle.test.ts`

**Interfaces:**

- Produces:
  - `type Layer = Face | "M" | "E" | "S" | "u" | "r" | "f" | "d" | "l" | "b" | "x" | "y" | "z"`
  - `type Move`: a `Layer`, alone or followed by `2` or `'`
  - `const MOVES: readonly Move[]` (54 entries)
  - `parseMoves(text: string): Move[]`, which throws `Error` naming the bad part
  - `applyMoves(facelets: string, moves: readonly Move[]): string`, with facelets in `URFDLB` order as `scrambleToFacelets` returns them
  - `recentre(facelets: string): string`, the same cube held so every centre is on its own face
  - `stickerSources(move: Move): Uint8Array` (54 entries: `next[i] = now[sources[i]]`)

- [ ] **Step 1: Write the failing tests**

```ts
const SOLVED = scrambleToFacelets("");

it.each(["M", "E", "S", "u", "r", "f", "d", "l", "b", "x", "y", "z"])("undoes %s", (layer) => {
  expect(applyMoves(SOLVED, parseMoves(`${layer} ${layer}'`))).toBe(SOLVED);
  expect(applyMoves(SOLVED, parseMoves(`${layer} ${layer}`))).toBe(applyMoves(SOLVED, parseMoves(`${layer}2`)));
});

it.each([
  ["r", "L x"],
  ["M", "R L' x'"],
  ["E", "U D' y'"],
  ["S", "F' B z"],
])("%s leaves the cube as %s does", (a, b) => {
  expect(applyMoves(SOLVED, parseMoves(a))).toBe(applyMoves(SOLVED, parseMoves(b)));
});

it("reads a scramble as people paste it", () => {
  expect(parseMoves("  R’ U2\n Rw  (M2 F`) ")).toEqual(["R'", "U2", "r", "M2", "F'"]);
});

it("names the part it cannot read", () => {
  expect(() => parseMoves("R U3 F")).toThrow('"U3" is not a 3x3 move');
});

it("ignores how the cube is held once recentred", () => {
  const mixed = scrambleToFacelets("R U F2 D'");
  expect(recentre(applyMoves(mixed, parseMoves("x y2")))).toBe(mixed);
});

it.each(CHECKED_SOLVES)("the checked moves of $clip end solved", ({ scramble, moves }) => {
  const end = applyMoves(scrambleToFacelets(scramble), parseMoves(moves));
  expect(recentre(end)).toBe(SOLVED);
});
```

`CHECKED_SOLVES` holds both solves. The scrambles are in `clips/WIN_20261218_14_02_23_Pro.txt` and `..._14_04_12_Pro.txt`. The moves are in the matching `.checked.txt` files, with the start hold put in front: `z' y'` for the first and `z y` for the second.

In `cube.oracle.test.ts`, add a case per entry of `MOVES`: `applyMoves(SOLVED, [move])` equals cubing.js for that move. cubing.js keeps centres in its own `CENTERS` orbit, so the helper must read it.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/cube`
Expected: FAIL, `./moves` cannot be found.

- [ ] **Step 3: Implement `src/cube/moves.ts`, and build `scrambleToFacelets` on `applyMoves`**

Reuse the position-and-normal geometry already in `cube.ts`; move it to `moves.ts` and delete the old `turn`. Compute the 54 source tables once, at module load. The existing strict check and its error text stay in `scrambleToFacelets`.

- [ ] **Step 4: Run the tests, then everything**

Run: `npx vitest run src/cube && npm run check`
Expected: PASS, including the existing `cube.test.ts` unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/cube
git commit -m "Cube model: every face, wide, slice and rotation move"
```

### Task 2: Recorded readings

**Files:**

- Create: `tools/readings/record.py`, `tools/readings/requirements.txt`, `src/tracking/readings.ts`, `src/fixtures/readings/solve-1.json`, `solve-2.json`, `routine.json`
- Modify: `lint/cubemetrics.ts`, `README.md`
- Test: `src/tracking/readings.test.ts`, `lint/cubemetrics.test.ts`

**Interfaces:**

- Produces:
  - `interface Reading { at: number; present: Float32Array; stickers: Float32Array; pose: Float32Array }`. `at` is ms since the first frame handed over; a file has no timer start, so the recorded clips begin about a second before the first turn. `present` has 6 chances, one per centre colour in `URFDLB` order. `stickers` has 6 × 9 × 7 chances: face, sticker, then the six colours and "hidden". `pose` is the reader's 3 × 3 orientation, row by row.
  - `interface RecordedClip { name: string; scramble: string; startHold: Move[]; moves: Move[]; endsSolved: boolean; readings: Reading[] }`
  - `unpackClip(raw: unknown): RecordedClip`, which throws if a length is wrong
  - JSON form: `{ name, scramble, startHold, moves, endsSolved, at: number[], data: string }`, where `data` is base64 of `uint8` values, 393 per frame (6 + 378 + 9). Chances are stored × 255, and pose as `(v + 1) × 127.5`.

- [ ] **Step 1: Write the failing tests**

```ts
it.each(["solve-1", "solve-2", "routine"])("%s unpacks to frames in order", (name) => {
  const clip = unpackClip(load(name));
  expect(clip.readings.length).toBeGreaterThan(500);
  clip.readings.forEach((r, i) => {
    expect(r.present).toHaveLength(6);
    expect(r.stickers).toHaveLength(378);
    expect(r.pose).toHaveLength(9);
    if (i > 0) expect(r.at).toBeGreaterThan(clip.readings[i - 1]!.at);
  });
});

it("gives each sticker chances that add up to one", () => {
  const { stickers } = unpackClip(load("solve-1")).readings[0]!;
  for (let s = 0; s < 54; s++) {
    const sum = stickers.slice(s * 7, s * 7 + 7).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(1, 1);
  }
});

it("refuses a clip whose data does not match its frames", () => {
  expect(() => unpackClip({ ...load("routine"), at: [0] })).toThrow(/393/);
});
```

In `lint/cubemetrics.test.ts`, add: a file in `src/tracking/` that imports from `../platform/browser` is reported by `cubemetrics/layering`.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/tracking lint`
Expected: FAIL.

- [ ] **Step 3: Write `tools/readings/record.py`**

Usage: `python -I tools/readings/record.py <clip.mp4> <models folder> <out.json> --start <s> --end <s> --scramble "..." --hold "..." --moves "..." [--solved]`

Port `clips/spike/read.py`: look in 720-pixel tiles until the cube is found, then follow the last box; crop at 1.5 × the box to 224 pixels. Read each frame three times, with the crop tilted by -20, 0 and 20 degrees, and average the stickers weighted by `present`, as `clips/spike/tta.py` and `cmpv.py` do. Keep the pose from the untilted view. Take frame times from the file. `requirements.txt` pins `opencv-python-headless`, `numpy` and `onnxruntime==1.32.0`. The script's header says where the models come from (`github.com/10FX/cubevision`, Apache-2.0, version 7) and that they are not stored in this repo.

- [ ] **Step 4: Record the three fixtures**

| Fixture   | Clip                        | Start, end (s) | Solved |
| --------- | --------------------------- | -------------- | ------ |
| `solve-1` | `WIN_20261218_14_02_23_Pro` | 15.0, 43.5     | yes    |
| `solve-2` | `WIN_20261218_14_04_12_Pro` | 5.5, 25.0      | yes    |
| `routine` | `WIN_20261218_14_05_05_Pro` | 1.5, 31.0      | no     |

The routine starts solved with no start hold. Its moves are `U D L R F B y y x' y z M M' M2 M2 U2 D2 B2`.

- [ ] **Step 5: Implement `unpackClip`, add `"tracking"` to `DOMAIN` in `lint/cubemetrics.ts`, and add `src/tracking/` and `tools/readings/` to the README tables**

- [ ] **Step 6: Run everything**

Run: `npm run check && du -sh src/fixtures/readings`
Expected: PASS, and at most 2 MB of fixtures.

- [ ] **Step 7: Commit**

```bash
git add tools src/tracking src/fixtures/readings lint README.md
git commit -m "Recorded sticker readings of three clips, and the script that records them"
```

### Task 3: Which faces turned

**Files:**

- Create: `src/tracking/simulate.ts`, `src/tracking/search.ts`
- Test: `src/tracking/search.test.ts`

**Interfaces:**

- Consumes: `Reading`, `unpackClip` (Task 2); `stickerSources`, `recentre`, `applyMoves` (Task 1).
- Produces:
  - `interface FaceTurn { face: Face; quarters: 1 | 2 | 3; at: number }`, where `face` is the centre colour that turned
  - `interface SearchSettings { beam: number; wrongFace: number; trust: number; turnCost: number; sameFaceCost: number }`
  - `const SETTINGS: SearchSettings`, the one setting used everywhere
  - `interface SearchRun { steps: SearchStep[]; best: () => FaceTurn[] }` and `interface SearchStep { at: number; states: Map<string, { score: number; index: number }> }`
  - `search(readings: readonly Reading[], start: string, settings?: SearchSettings): SearchRun`, where `start` is recentred facelets
  - `tidyTurns(turns: readonly FaceTurn[]): FaceTurn[]`, which merges turns of one face with nothing but its opposite between them, drops those that cancel, and puts opposite faces in a fixed order
  - `simulateReadings(options: { start: string; turns: FaceTurn[]; end: number; fps: number; wrong: number; hidden: number; seed: number; gaps?: [number, number][] }): Reading[]`

**The search, per frame:**

1. Each kept state may stay, or make one of the 18 face turns. A turn costs `turnCost`, plus `sameFaceCost` if the same face turned last.
2. Equal states are merged, keeping the better score.
3. A state's score for a frame is the sum, over faces with `present` above 0.3, of `present × (log((1 − wrongFace) × P(stickers) + wrongFace × P(random)) − log P(random))`, then `× trust`. `P(stickers)` multiplies the chance of the state's colour at the eight stickers around the centre, each weighted by how visible that sticker is, with every chance mixed as `0.97 p + 0.03 / 6`. A whole face misread then costs a fixed amount at most.
4. **Still frames count less.** A frame's `trust` is multiplied by how much its readings differ from the last frame that counted in full, from 0.1 for the same readings to 1. The experiment lacked this, and holding still for seconds made one repeated misreading look certain.
5. Keep the best `beam` states within 40 of the best.

Start from `{ beam: 400, wrongFace: 0.4, trust: 0.4, turnCost: 6, sameFaceCost: 2 }`.

- [ ] **Step 1: Write the failing tests**

```ts
const faces = (turns: FaceTurn[]) => tidyTurns(turns).map((t) => `${t.face}${t.quarters}`);

it("follows a clean solve exactly", () => {
  expect(faces(search(simulateReadings({ ...SOLVE, wrong: 0, hidden: 0 }), SOLVE.start).best())).toEqual(
    faces(SOLVE.turns),
  );
});

it("gets at least 17 of 20 noisy solves exactly right", () => {
  const exact = range(20).filter((seed) => isExact({ ...SOLVE, wrong: 0.1, hidden: 0.2, seed }));
  expect(exact.length).toBeGreaterThanOrEqual(17);
});

it("invents no turns while the cube is held still for ten seconds", () => {
  const readings = simulateReadings({
    start: SOLVED,
    turns: [],
    end: 10_000,
    fps: 30,
    wrong: 0.2,
    hidden: 0.2,
    seed: 1,
  });
  expect(search(readings, SOLVED).best()).toEqual([]);
});

it("carries on after a quarter of a second without frames", () => {
  expect(isExact({ ...SOLVE, wrong: 0.05, hidden: 0.1, seed: 3, gaps: [[4000, 4256]] })).toBe(true);
});

it("gives each turn a time within 150 ms", () => {
  const found = search(simulateReadings({ ...SOLVE, wrong: 0, hidden: 0 }), SOLVE.start).best();
  found.forEach((turn, i) => expect(Math.abs(turn.at - SOLVE.turns[i]!.at)).toBeLessThanOrEqual(150));
});

it("drops turns that cancel and joins turns that add up", () => {
  expect(faces(turnsOf("U U' R R L R"))).toEqual(["R3", "L1"]);
});
```

`SOLVE` is the second solve's scramble and checked moves, as face turns named by centre colour, evenly spaced at 4 turns a second. Simulated misreadings last 5 to 15 frames, as real ones do, and a turning layer reads as a mix of before and after for 100 ms.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/tracking/search.test.ts`
Expected: FAIL, `./search` cannot be found.

- [ ] **Step 3: Implement `simulate.ts` and `search.ts`**

Hold states in one `Uint8Array` (54 per state) and find equal states with a 64-bit hash kept as two 32-bit numbers, so nothing is allocated per state.

- [ ] **Step 4: Run the tests, then everything**

Run: `npx vitest run src/tracking/search.test.ts && npm run check`
Expected: PASS, with the search tests taking under 20 s together.

- [ ] **Step 5: Commit**

```bash
git add src/tracking
git commit -m "Search for the face turns that fit a run of sticker readings"
```

### Task 4: Both directions, and an honest answer

**Files:**

- Create: `src/tracking/reconstruct.ts`, `src/tracking/clips.test.ts`
- Test: `src/tracking/reconstruct.test.ts`

**Interfaces:**

- Consumes: everything Task 3 produces.
- Produces:
  - `type Outcome = { kind: "full" } | { kind: "partial"; until: number } | { kind: "noFit" }`
  - `interface Reconstruction { turns: FaceTurn[]; outcome: Outcome; fit: number }`
  - `reconstruct(readings: readonly Reading[], scramble: string, options: { expectSolved: boolean }): Reconstruction`

**How it decides:**

1. Search forwards from the scramble. If `expectSolved`, also search backwards from solved, and join the two at the frame and state with the best summed score.
2. With `expectSolved`, an answer must join the two directions. A forward-only answer that ends elsewhere is never returned as full. `expectSolved: false` exists for the routine clip and for tests.
3. `fit` is the mean score per counted frame. Below the floor, the outcome is `noFit` and `turns` is empty.
4. If the two directions never meet, or a stretch of one second fits below the floor, the outcome is `partial`, `until` is the last moment before that stretch, and `turns` stops there.

- [ ] **Step 1: Write the failing tests on the recorded clips**

```ts
const exact = (name: string) => {
  const clip = unpackClip(load(name));
  const found = reconstruct(clip.readings, clip.scramble, { expectSolved: clip.endsSolved });
  return { found, errors: turnErrors(found.turns, turnsByCentre(clip)), total: turnsByCentre(clip).length };
};

it.each([
  ["solve-1", 82],
  ["solve-2", 67],
])("recovers every face turn of %s", (name, total) => {
  const result = exact(name);
  expect(result.total).toBe(total);
  expect(result.errors).toBe(0);
  expect(result.found.outcome).toEqual({ kind: "full" });
});

it("recovers the routine", () => {
  expect(exact("routine").errors).toBe(0);
});
```

`turnErrors` is the edit distance between tidied turns. `turnsByCentre` turns the checked moves into face turns named by centre colour, and is exported from `reconstruct.ts`.

- [ ] **Step 2: Write the failing honesty tests**

```ts
it("does not force an ending on a solve that was cut short", () => {
  const clip = unpackClip(load("solve-2"));
  const cut = clip.readings.filter((r) => r.at < clip.readings.at(-1)!.at - 5000);
  expect(reconstruct(cut, clip.scramble, { expectSolved: true }).outcome.kind).not.toBe("full");
});

it.each(["solve-1", "solve-2"])("says the wrong scramble does not fit %s", (name) => {
  const clip = unpackClip(load(name));
  expect(reconstruct(clip.readings, "R U F2 D' L B2 U' R2", { expectSolved: true }).outcome.kind).toBe("noFit");
});

it("keeps the part before the picture is lost", () => {
  const { outcome } = reconstruct(blindFrom(SOLVE_READINGS, 9000), SOLVE_SCRAMBLE, { expectSolved: false });
  expect(outcome.kind).toBe("partial");
  expect(outcome.kind === "partial" && Math.abs(outcome.until - 9000)).toBeLessThanOrEqual(1000);
});
```

- [ ] **Step 3: Run them and see them fail**

Run: `npx vitest run src/tracking/reconstruct.test.ts src/tracking/clips.test.ts`
Expected: FAIL, `./reconstruct` cannot be found.

- [ ] **Step 4: Implement `reconstruct.ts`, then set the floor from measurements**

Print `fit` for both solves with the right scramble and with ten wrong ones. Put the floor halfway between the lowest right fit and the highest wrong fit, and write both numbers in the commit message. If they overlap, stop and report it.

- [ ] **Step 5: Check that one setting works, and is not a lucky one**

Run the three clips with each `SETTINGS` value 25% lower and 25% higher, one at a time (10 runs per clip). Both solves must stay exact in at least 8 of 10. Record the table in `docs/research/cube-tracking.md`, section 10.

**Stop rule:** if no single setting gives all three clips exactly, stop. Report which clip fails and where, with the frames. Do not add a setting per clip and do not loosen a test.

- [ ] **Step 6: Run everything**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/tracking docs/research/cube-tracking.md
git commit -m "Reconstruct a solve from both ends, and say when it does not fit"
```

### Task 5: Names: wide moves, slices and rotations

**Files:**

- Create: `src/tracking/naming.ts`
- Modify: `src/tracking/clips.test.ts`, `docs/specs/cube-tracking.md`, `docs/research/cube-tracking.md`
- Test: `src/tracking/naming.test.ts`

**Interfaces:**

- Consumes: `FaceTurn`, `Reading`, `Reconstruction`, `Move`.
- Produces:
  - `interface NamedMove { move: Move; at: number; sure: boolean }`
  - `nameMoves(turns: readonly FaceTurn[], readings: readonly Reading[], options?: { startHold?: readonly Move[]; algorithms?: readonly string[] }): NamedMove[]`
  - The spec's single entry point, in `src/tracking/reconstruct.ts`: `reconstructSolve(readings: readonly Reading[], scramble: string, options?: { expectSolved?: boolean; startHold?: readonly Move[]; algorithms?: readonly string[] }): Reconstruction`, with `Reconstruction = { moves: NamedMove[]; outcome: Outcome; fit: number }` as the spec gives it. Task 4's face-turn result is renamed `TurnSearch = { turns: FaceTurn[]; outcome: Outcome; fit: number }`, and its function `findTurns`. Tests of later work go through `reconstructSolve`.
  - `tools/algorithms/fetch-jperm.mjs`: renders jperm.net's 2-look OLL, 2-look PLL, OLL and PLL pages in headless Edge and writes `clips/algorithms/jperm.json` as `{ source, fetched, sets: { name, cases: { name, alg }[] }[] }`. It is run by hand, never by tests.

**How it names:**

1. Follow which of the 24 ways the cube is held, frame by frame, with the Viterbi algorithm. A hold is scored by how far it is from the reader's pose and by which centres the reader sees. Changing hold costs a fixed amount per quarter turn.
2. The camera does not move, so learn its viewpoint once, from `solve-1`, and store it as `CAMERA` in `naming.ts`; refine it per clip by at most 40 degrees. Fitting it afresh on `solve-2` settled on a wrong viewpoint. Never trust one frame's pose: it jumps between look-alike holds. Port `clips/spike/hold2.py`, starting from weight 0.3 and change cost 12, which found all 7 rotations of the two solves and invented none.
3. Without `startHold`, all 24 are possible at the start, with white on top and green in front preferred.
4. A hold change within 150 ms of a turn on the same axis belongs to that turn: one outer layer makes a wide move, two opposite layers turning together make a slice. Any other hold change is a rotation of its own.
5. When a wide move and its face-turn form fit equally well, prefer the one that occurs in a short list of common algorithms, such as `r' U r` over `L' F L`. This may choose a name, never a turn, and `sure` is then false.
6. `sure` is also false when the best other naming scores within a fixed margin.

- [ ] **Step 1: Write the failing tests on simulated readings**

```ts
it.each([
  ["r U r'", "r U r'"],
  ["L x U", "L x U"],
  ["M U M'", "M U M'"],
  ["R L' U", "R L' U"],
  ["y R U R'", "y R U R'"],
])("names %s as it was made", (made, expected) => {
  expect(namesOf(simulateMoves(made, { pauseMs: 400 }))).toEqual(parseMoves(expected));
});

it("never changes the cube by naming it", () => {
  const { turns, readings, scramble } = SOLVE_2;
  const named = nameMoves(turns, readings).map((m) => m.move);
  expect(recentre(applyMoves(scrambleToFacelets(scramble), named))).toBe(SOLVED);
});

it("uses a known algorithm to choose between names, and marks it unsure", () => {
  const readings = withoutPose(simulateMoves("x R2 F R F' R U2 r' U r U2", { pauseMs: 150 }));
  const named = nameMoves(...readings, { algorithms: ["x R2 F R F' R U2 r' U r U2"] });
  expect(named.map((m) => m.move)).toEqual(parseMoves("x R2 F R F' R U2 r' U r U2"));
  expect(named.filter((m) => m.move.startsWith("r")).every((m) => !m.sure)).toBe(true);
});

it("never lets an algorithm change which layers turned", () => {
  const named = nameMoves(...simulateMoves("R U R' U'", { pauseMs: 400 }), { algorithms: ["R U R' U2"] });
  expect(named.map((m) => m.move)).toEqual(parseMoves("R U R' U'"));
});

it("marks a name it cannot tell as unsure", () => {
  const named = nameMoves(...withoutPose(simulateMoves("r U", { pauseMs: 400 })));
  expect(named.some((m) => !m.sure)).toBe(true);
});
```

`simulateMoves` extends `simulate.ts` to take moves instead of face turns and to fill in `pose`, turning it through a wide move, slice or rotation over 150 ms.

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/tracking/naming.test.ts`
Expected: FAIL, `./naming` cannot be found.

- [ ] **Step 3: Implement `nameMoves`**

- [ ] **Step 4: Add the go or stop test on the clips**

```ts
it("names at least 90% of all moves as the checked lists do", () => {
  const scores = ["solve-1", "solve-2", "routine"].map(nameScore);
  expect(sum(scores.map((s) => s.right)) / sum(scores.map((s) => s.total))).toBeGreaterThanOrEqual(0.9);
});
```

Also print, without a pass mark, how many of the 2 wide moves, 4 slices and 12 rotations were right. They are few, so the share of all moves could hide them.

**Stop rule:** if this fails, keep the code and the simulated tests, mark every wide, slice and rotation name as unsure, record the numbers, and report. The face turns from Task 4 stand on their own.

- [ ] **Step 5: Write the results into the spec and the research note**

In the spec's "Results so far", replace "Names are not tested" and "The routine clip is not solved" with what was measured.

- [ ] **Step 6: Run everything**

Run: `npm run check`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add src/tracking docs
git commit -m "Name wide moves, slices and rotations from how the cube is held"
```

---

### Task 6: Training the reader on the owner's solves

**Files:**

- Create: `tools/training/labels.ts`, `tools/training/train.py`, `tools/training/judge.py`, `tools/training/README.md`, `tools/training/requirements.txt`
- Modify: `README.md`, `.gitignore`
- Test: `src/tracking/labels.test.ts`

**Interfaces:**

- Consumes: `reconstructSolve`, `unpackClip`, `applyMoves`, `recentre` (Tasks 1 to 5); the readings JSON form (Task 2).
- Produces:
  - `frameLabels(clip: RecordedClip, result: Reconstruction): FrameLabel[] | null`, exported from `src/tracking/labels.ts` and wrapped by `tools/training/labels.ts`. `FrameLabel = { at: number; stickers: string; hold: Move[] }`: the recentred cube at that frame, and how it is held. It returns `null` unless the outcome is `full`, and it leaves out frames within 150 ms of a move.
  - `tools/training/labels.ts` writes `clips/training/<clip>.labels.json`. It is bundled with rolldown (already a dev dependency) and run with Node, so no new npm dependency is needed.
  - `train.py <clips folder> --hold-out <clip>` fine-tunes a copy of cubevision v7's reader on the labelled frames and writes `clips/models/reader-<date>.onnx`. Crops are made the same way as `record.py`'s. A sticker is a training target only where the original reader called it visible; the rest are ignored.
  - `judge.py <model> <held-out clip>` records the held-out clip's readings with the given model, and prints stickers right and whether `reconstructSolve` recovered it exactly, for the old and new readers side by side.
  - PyTorch and onnx2torch go in a virtual environment under `clips/`, never in the repository.

- [ ] **Step 1: Write the failing tests**

```ts
it("labels every frame away from a move with the cube as it was then", () => {
  const clip = unpackClip(load("solve-2"));
  const labels = frameLabels(clip, reconstructSolve(clip.readings, clip.scramble))!;
  expect(labels.length).toBeGreaterThan(200);
  expect(labels[0]!.stickers).toBe(recentre(applyMoves(scrambleToFacelets(clip.scramble), clip.startHold)));
  expect(labels.at(-1)!.stickers).toBe(SOLVED);
});

it("labels nothing from a reconstruction that is not full", () => {
  const clip = unpackClip(load("solve-2"));
  expect(frameLabels(clip, { moves: [], outcome: { kind: "noFit" }, fit: 0 })).toBeNull();
});
```

- [ ] **Step 2: Run them and see them fail**

Run: `npx vitest run src/tracking/labels.test.ts`
Expected: FAIL, `./labels` cannot be found.

- [ ] **Step 3: Implement `frameLabels`, `tools/training/labels.ts`, `train.py` and `judge.py`**

- [ ] **Step 4: Prove the pipeline on the clips that exist**

Until the owner's new clips exist: label `solve-1`, train on it, and judge on `solve-2`. Record the before and after numbers in `docs/research/cube-tracking.md`, section 11. One solve is far too little to train on, so a gain is not expected; this step proves the pipeline runs end to end, nothing more.

**Rule from the spec:** a new reader is used only if the held-out solve's stickers right and its move recovery both improve. Otherwise keep the old one and record why.

- [ ] **Step 5: Run everything**

Run: `npm run check && git status --short`
Expected: PASS, and no file under `clips/`, no video, no image and no `.onnx` among the changes.

- [ ] **Step 6: Commit**

```bash
git add src/tracking tools README.md .gitignore docs/research/cube-tracking.md
git commit -m "Label frames from exact reconstructions and train the reader on them"
```

---

## After this plan

Once the owner has recorded the new clips (15 solves and one routine from the new camera position, at 60 fps), label them, train, and judge on the held-out solve.

Milestone 3 (attach a video, watch it analysed and replayed) gets its own plan. Before its result can be judged, it needs one new solve clip that was never used for tuning.
