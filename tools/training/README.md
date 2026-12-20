# Training the reader on your own solves

Fine-tunes a copy of cubevision v7's reader (Apache-2.0) on frames from your own clips, labelled by exact reconstructions. Everything it reads and writes stays under `clips/`, which is kept out of git: the videos, the labels, the virtual environment and the trained model.

## Once

```sh
py -3.12 -m venv clips/training/venv
clips/training/venv/Scripts/python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
clips/training/venv/Scripts/python -m pip install -r tools/training/requirements.txt
npx rolldown tools/training/labels.ts --file clips/training/labels.mjs --format esm --platform node
```

## Each time

1. Record each clip's readings with `tools/readings/record.py`, as for the move search.
2. Label the frames of every exactly recovered solve. A solve that is not recovered in full is refused, so no label is wrong. Frames within 150 ms of a move are left out.

   ```sh
   node clips/training/labels.mjs label <readings.json> <video file name in clips/> <start seconds>
   ```

3. Train, keeping one solve back:

   ```sh
   clips/training/venv/Scripts/python -I tools/training/train.py clips --hold-out solve-2
   ```

4. Judge the new reader on the held-back solve, beside the original:

   ```sh
   clips/training/venv/Scripts/python -I tools/training/judge.py clips/models/reader-<date>.onnx <held-back readings.json>
   ```

Use the new reader only if both its stickers right and its move recovery improve on the held-back solve. Otherwise keep the original and write down why.

If `clips/algorithms/jperm.json` exists (from `tools/algorithms/fetch-jperm.mjs`), labelling uses J Perm's algorithms as naming hints.
