"""Judge a trained reader on the held-out clip, side by side with the original.

    clips/training/venv/Scripts/python -I tools/training/judge.py clips/models/reader-<date>.onnx \
        src/fixtures/readings/solve-2.json

The held-out clip's readings (recorded with the original reader) and its labels
(clips/training/<clip>.labels.json) must exist. The clip is recorded again with the
new reader through tools/readings/record.py. For each reader this prints the share of
stickers it calls visible that match the labelled cube, and whether the move search
recovers every face turn (through clips/training/labels.mjs, built from labels.ts).

A new reader replaces the old one only if both numbers improve.
"""

import argparse
import base64
import json
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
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
        ["node", os.path.join(clips, "training", "labels.mjs"), "check", path],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(out.stdout.strip().splitlines()[-1])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("model", help="the trained reader")
    ap.add_argument("readings", help="the held-out clip's readings from the original reader")
    ap.add_argument("--clips", default="clips")
    ap.add_argument("--models", default=None)
    args = ap.parse_args()
    models = args.models or os.path.join(args.clips, "models", "cubevision-v7")

    with open(args.readings, encoding="utf-8") as f:
        old = json.load(f)
    with open(os.path.join(args.clips, "training", f"{old['name']}.labels.json"), encoding="utf-8") as f:
        labels = json.load(f)

    os.makedirs(os.path.join(args.clips, "training", "judge"), exist_ok=True)
    new_path = os.path.join(args.clips, "training", "judge", f"{old['name']}.json")
    command = [
        sys.executable,
        "-I",
        os.path.join(HERE, "..", "readings", "record.py"),
        os.path.join(args.clips, labels["video"]),
        models,
        new_path,
        "--start",
        str(labels["start"]),
        "--end",
        str(labels["start"] + old["at"][-1] / 1000 + 0.01),
        "--scramble",
        old["scramble"],
        "--hold",
        old["startHold"],
        "--moves",
        old["moves"],
        "--reader",
        args.model,
    ] + (["--solved"] if old["endsSolved"] else [])
    subprocess.run(command, check=True)
    with open(new_path, encoding="utf-8") as f:
        new = json.load(f)

    print(f"held-out clip: {old['name']}")
    for name, readings, path in (("original", old, args.readings), ("trained", new, new_path)):
        share, seen = stickers_right(readings, labels)
        result = recovered(path, args.clips)
        exact = result["outcome"] == "full" and result["errors"] == 0
        print(
            f"{name:9} stickers right {share:.3f} of {seen} seen; "
            f"face turns: {result['outcome']}, {result['errors']} errors of {result['total']}"
            f"{' (exact)' if exact else ''}"
        )


if __name__ == "__main__":
    main()
