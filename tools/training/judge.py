"""Judge a trained reader on held-out clips, side by side with the original.

    clips/training/venv/Scripts/python -I tools/training/judge.py clips/models/reader-<date>.onnx \
        clips/readings/new-4.json clips/readings/new-9.json

Each clip needs its labels (clips/training/<clip>.labels.json) and its kept pictures
(tools/training/crops.py). Both readers read the same pictures. For each this prints
the share of stickers it calls visible that match the labelled cube, how many it calls
visible, and the face turns wrong: with the solved ending known, and without it.
The move search runs through clips/training/labels.mjs, built from labels.ts.
"""

import argparse
import base64
import json
import os
import subprocess
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crops  # noqa: E402

FACES = "URFDLB"
FRAME = 6 + 54 * 7 + 9


def stickers_right(readings, labels):
    data = np.frombuffer(base64.b64decode(readings["data"]), dtype=np.uint8).reshape(-1, FRAME)
    by_time = dict(zip(readings["at"], data))
    right = seen = 0
    for label in labels["labels"]:
        frame = by_time.get(label["at"])
        if frame is None:
            continue
        present = frame[:6] / 255
        chances = frame[6 : 6 + 54 * 7].reshape(54, 7)
        guess = chances.argmax(-1)
        for i, colour in enumerate(label["stickers"]):
            if guess[i] == 6 or present[i // 9] <= 0.5:
                continue
            seen += 1
            right += guess[i] == FACES.index(colour)
    return right / max(seen, 1), seen


def recovered(path, clips):
    out = subprocess.run(
        ["node", "--max-old-space-size=8000", os.path.join(clips, "training", "labels.mjs"), "check", path],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(out.stdout.strip().splitlines()[-1])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("model", help="the trained reader")
    ap.add_argument("readings", nargs="+", help="the held-out clips' readings from the original reader")
    ap.add_argument("--clips", default="clips")
    ap.add_argument("--models", default=None)
    args = ap.parse_args()
    models = args.models or os.path.join(args.clips, "models", "cubevision-v7")
    readers = {"original": os.path.join(models, "cube-reader.fp32.onnx"), "trained": args.model}

    for old_path in args.readings:
        with open(old_path, encoding="utf-8") as f:
            name = json.load(f)["name"]
        with open(os.path.join(args.clips, "training", f"{name}.labels.json"), encoding="utf-8") as f:
            labels = json.load(f)
        for which, model in readers.items():
            path = os.path.join(args.clips, "training", "judge", f"{name}.{which}.json")
            crops.read(os.path.join(args.clips, "training", "crops", f"{name}.npz"), old_path, path, model, labels["start"])
            with open(path, encoding="utf-8") as f:
                share, seen = stickers_right(json.load(f), labels)
            result = recovered(path, args.clips)
            print(
                f"{name:8} {which:9} stickers right {share:.3f} of {seen}; {result['outcome']}, fit {result['fit']:.2f}; "
                f"turns wrong {result['errors']}, without the ending {result['openErrors']}, of {result['total']}",
                flush=True,
            )


if __name__ == "__main__":
    main()
