"""Judge a trained reader on held-out clips, side by side with the original or another reader.

    clips/training/venv/Scripts/python -I tools/training/judge.py clips/models/reader-<date>.onnx \
        clips/readings/new-4.json clips/readings/new-9.json [--against clips/models/reader-acer-60-any.onnx]

Each clip needs its labels (clips/training/<clip>.labels.json) and its kept pictures
(tools/training/crops.py). Both readers read the same pictures. For each this prints
the share of stickers right on the same stickers for both, those the reader judged against
calls visible; the share right on the stickers it calls visible itself, and how many; and the
face turns wrong: with the solved ending known, and without it. The middle stickers are left
out, as they are always right. The move search runs through clips/training/labels.mjs, built
from labels.ts.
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


def frames(readings):
    data = np.frombuffer(base64.b64decode(readings["data"]), dtype=np.uint8).reshape(-1, FRAME)
    return crops.by_time(zip(readings["at"], data))


def stickers_right(readings, labels, against):
    """(stickers right among those `against` calls visible, right among its own visible ones, how many those are)."""
    ours, theirs = frames(readings), frames(against)
    own, same = [], []
    for label in labels["labels"]:
        mine, other = ours(label["at"]), theirs(label["at"])
        if mine is None or other is None:
            continue
        truth = np.array([FACES.find(colour) for colour in label["stickers"]])
        chances = mine[6 : 6 + 54 * 7].reshape(54, 7)
        right = chances[:, :6].argmax(-1) == truth
        own.append(right[visible(mine)])
        same.append(right[visible(other)])
    own, same = np.concatenate(own), np.concatenate(same)
    return same.mean(), own.mean(), len(own)


def visible(frame):
    present, chances = frame[:6] / 255, frame[6 : 6 + 54 * 7].reshape(54, 7)
    return (np.repeat(present, 9) > 0.5) & (chances.argmax(-1) != 6) & (np.arange(54) % 9 != 4)


def recovered(path, tool):
    out = subprocess.run(
        ["node", "--max-old-space-size=8000", tool, "check", path],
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
    ap.add_argument("--against", default=None, help="the reader to judge against (default: cubevision v7's)")
    ap.add_argument("--labels", default=None, help="folder of labels (default: CLIPS/training)")
    ap.add_argument("--tool", default=None, help="the built labels.ts (default: CLIPS/training/labels.mjs)")
    ap.add_argument("--out", default=None, help="folder for the readings (default: CLIPS/training/judge)")
    args = ap.parse_args()
    models = args.models or os.path.join(args.clips, "models", "cubevision-v7")
    readers = {"original": os.path.join(models, "cube-reader.fp32.onnx"), "trained": args.model}
    if args.against:
        readers = {"against": args.against, "trained": args.model}
    training = os.path.join(args.clips, "training")

    for old_path in args.readings:
        with open(old_path, encoding="utf-8") as f:
            name = json.load(f)["name"]
        with open(os.path.join(args.labels or training, f"{name}.labels.json"), encoding="utf-8") as f:
            labels = json.load(f)
        against = None
        for which, model in readers.items():
            path = os.path.join(args.out or os.path.join(training, "judge"), f"{name}.{which}.json")
            crops.read(os.path.join(args.clips, "training", "crops", f"{name}.npz"), old_path, path, model, labels["start"])
            with open(path, encoding="utf-8") as f:
                readings = json.load(f)
            against = against or readings
            same, own, seen = stickers_right(readings, labels, against)
            result = recovered(path, args.tool or os.path.join(training, "labels.mjs"))
            print(
                f"{name:8} {which:9} stickers right {same:.3f} on the same ones, {own:.3f} of its own {seen}; "
                f"{result['outcome']}, fit {result['fit']:.2f}; "
                f"turns wrong {result['errors']}, without the ending {result['openErrors']}, of {result['total']}",
                flush=True,
            )


if __name__ == "__main__":
    main()
