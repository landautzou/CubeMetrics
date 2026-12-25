# Training the reader on your own solves

Fine-tunes a copy of cubevision v7's reader (Apache-2.0) on frames from your own clips, labelled by exact reconstructions. Everything it reads and writes stays under `clips/`, which is kept out of git: the videos, the labels, the virtual environment and the trained model.

## Once

```sh
py -3.12 -m venv clips/training/venv
clips/training/venv/Scripts/python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
clips/training/venv/Scripts/python -m pip install -r tools/training/requirements.txt
npx rolldown tools/training/labels.ts --file clips/training/labels.mjs --format esm --platform node
```

With an NVIDIA graphics card, make `clips/training/venv-gpu` the same way but install torch from `https://download.pytorch.org/whl/cu126` and `onnxruntime-directml` in place of `onnxruntime`. Reading and training then run about ten times faster. The same commands work in either.

## Each time

1. Record each clip's readings with `tools/readings/record.py`, as for the move search.
2. Label the frames of every exactly recovered solve. A solve that is not recovered in full is refused, so no label is wrong. Frames within 150 ms of a move are labelled in part: the stickers that move are left out.

   ```sh
   node clips/training/labels.mjs label <readings.json> <video file name in clips/> <start seconds>
   ```

3. Keep the cube from each video. This stores a small picture around the cube for every frame, so the video can be deleted afterwards and the reader retrained or judged without it.

   ```sh
   clips/training/venv/Scripts/python -I tools/training/crops.py keep clips/<video> clips/training/crops/<clip>.npz
   ```

4. Train, keeping some solves back for judging and one for choosing the best round:

   ```sh
   clips/training/venv/Scripts/python -I tools/training/train.py clips --hold-out new-4 new-9 --check new-11
   ```

   To go on from a reader already trained, give it with `--start`. After the camera or the light changes, name the clips recorded since with `--favour`, by the start of their names, so they fill half of each round. `tools/training/average.py` averages the weights of readers trained from the same start.

5. Judge the new reader on the held-back solves, beside the original. Both read the same kept pictures.

   ```sh
   clips/training/venv/Scripts/python -I tools/training/judge.py clips/models/reader-<date>.onnx clips/readings/new-4.json clips/readings/new-9.json
   ```

Use the new reader only if its stickers right and its move recovery improve on the held-back solves, and it still recovers solves from older camera positions. Stickers right is held down by answers that are right in their moves but off in their times, so move recovery decides. Compare stickers right on the same stickers for both readers, since a reader that calls more stickers visible is scored on harder ones. Otherwise keep the original and write down why.

If `clips/algorithms/jperm.json` exists (from `tools/algorithms/fetch-jperm.mjs`), labelling uses J Perm's algorithms as naming hints.

The trained reader is the original reader's graph with the trained weights written in, so like the original it takes any number of views per call: 3 for the recorder, 24 for the browser's 8 frames at a time. A reader written by an older `train.py`, such as `reader-acer-60.onnx`, takes exactly 3. Write it again so it takes any number; its outputs stay within 1e-4 of the old file's:

```sh
clips/training/venv/Scripts/python -I tools/training/train.py reexport clips/models/reader-acer-60.onnx clips/models/reader-acer-60-any.onnx
```

## Checking the move names

Read the kept pictures again with the trained reader, so every clip is named from the same reader. Take `<start>` from `clips/training/<clip>.labels.json`.

```sh
clips/training/venv-gpu/Scripts/python -I tools/training/crops.py read clips/training/crops/<clip>.npz clips/readings/<clip>.json clips/readings/trained/<clip>.json --reader clips/models/reader-acer-60.onnx --start <start>
```

Name the moves. This writes `<clip>.names.json` (each move with its time and whether it is sure) and `<clip>.txt` (the plain list, from the first turn) to `clips/review/`, and prints how many edits the list is from the clip's answer key, if it has one. The camera defaults to `clips/readings/camera-60.json`. The wide moves and slices it may use are the ones found in the answer keys of the readings files beside the clip: a turn with a cube turn becomes, say, `d'` only once a corrected list contains a `d`, and is `U' y` until then. A `.txt` that no longer matches its `.names.json` has been corrected by hand, so the command leaves both files alone.

```sh
node clips/training/labels.mjs names clips/readings/trained/<clip>.json [--camera <camera.json>] [--out <dir>]
```

Make a review video for each solve from its kept pictures: the cube beside the named moves, the move being made highlighted, unsure moves in orange, at half speed. Then correct `clips/review/<clip>.txt` by hand, as a plain move list from the first turn.

```sh
clips/training/venv-gpu/Scripts/python -I tools/training/review.py clips/training/crops/<clip>.npz clips/review/<clip>.names.json clips/review/<clip>.mp4 --start <start>
```

Turn a corrected list into the clip's answer key. This writes the list into the readings file's `moves`, after the cube turns named before the first turn, and prints whether the list solves the cube from the scramble and how many turns the search missed (`turnErrors`).

```sh
node clips/training/labels.mjs key clips/readings/trained/<clip>.json clips/review/<clip>.txt [--camera <camera.json>]
```

## The habits file for the app

The app names moves the way the offline tools do, from the owner's habits: the layers the answer keys turn and the camera. Write them once, then pick the file in the app's ☰ menu, Solve analysis. It holds only layer letters and the camera's numbers.

```sh
node clips/training/labels.mjs habits clips/readings/trained [--camera <camera.json>] [--out clips/habits.json]
```

It reads the `moves` of every readings file in the folder, prints which keys it read and the layers they turn, and writes `{ uses, camera }`. The camera defaults to `clips/readings/camera-60.json`. Write it again after a new key adds a layer, such as a first `d`.
