"""Record a clip's sticker readings for the move search.

Uses cubevision's version 7 detector and reader (Apache-2.0,
https://github.com/10FX/cubevision). The models are not stored in this
repository: download them and pass their folder.

    python -I tools/readings/record.py CLIP.mp4 MODELS_DIR OUT.json \
        --start 15 --end 43.5 --scramble "R U ..." --hold "z' y'" \
        --moves "U D' ..." [--solved] [--reader other-reader.onnx]

The output holds numbers only: no pixels. For each frame where the cube is
found: 6 face chances, 6 x 9 x 7 sticker chances and the reader's 3 x 3
orientation, one byte each, base64-encoded.
"""

import argparse
import base64
import json
import os
import sys
import time

import cv2
import numpy as np
import onnxruntime as ort

TILTS = (-20.0, 0.0, 20.0)
TILE = 720
CROP = 224
FRAME_BYTES = 6 + 54 * 7 + 9


def session(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = max(1, (os.cpu_count() or 4) // 4)
    graphics = "DmlExecutionProvider"
    if graphics not in ort.get_available_providers():
        return ort.InferenceSession(path, options, providers=["CPUExecutionProvider"])
    options.enable_mem_pattern = False
    options.log_severity_level = 3
    return ort.InferenceSession(path, options, providers=[graphics, "CPUExecutionProvider"])


def tensor(images):
    return np.stack([im[:, :, ::-1].transpose(2, 0, 1) for im in images]).astype(np.float32) / 255


def square(frame, cx, cy, size, out, tilt=0.0):
    """The square of `size` pixels around (cx, cy), turned by `tilt` degrees, scaled to `out` pixels."""
    m = cv2.getRotationMatrix2D((cx, cy), tilt, out / size)
    m[0, 2] += out / 2 - cx
    m[1, 2] += out / 2 - cy
    flags = cv2.INTER_AREA if size > out else cv2.INTER_LINEAR
    return cv2.warpAffine(frame, m, (out, out), flags=flags, borderValue=(128, 128, 128))


class Finder:
    """Looks for the cube in tiles until it is found, then follows the last box."""

    def __init__(self, detector):
        self.detector = detector
        self.last = None

    def look(self, frame, cx, cy, size):
        boxes, conf = self.detector.run(None, {"image": tensor([square(frame, cx, cy, size, 320)])})
        x0, y0, x1, y1 = boxes[0]
        return float(conf[0, 0]), (cx - size / 2 + (x0 + x1) / 2 * size, cy - size / 2 + (y0 + y1) / 2 * size,
                                   max(x1 - x0, y1 - y0) * size)

    def find(self, frame):
        h, w = frame.shape[:2]
        if self.last is not None:
            conf, box = self.look(frame, self.last[0], self.last[1], max(4 * self.last[2], 400))
            if conf >= 0.5:
                self.last = box
                return box
        best = (0.0, None)
        for cy in (h / 3, 2 * h / 3):
            for cx in np.linspace(TILE / 2, max(TILE / 2, w - TILE / 2), 4):
                conf, box = self.look(frame, cx, cy, TILE)
                if conf > best[0]:
                    best = (conf, box)
        if best[0] < 0.5:
            self.last = None
            return None
        conf, box = self.look(frame, best[1][0], best[1][1], max(4 * best[1][2], 400))
        self.last = box if conf >= 0.5 else best[1]
        return self.last


def probabilities(x, axis=-1):
    if x.min() >= 0 and x.max() <= 1.001:
        return x
    e = np.exp(x - x.max(axis=axis, keepdims=True))
    return e / e.sum(axis=axis, keepdims=True)


def read_frame(reader, frame, box):
    views = [square(frame, box[0], box[1], 1.5 * box[2], CROP, tilt) for tilt in TILTS]
    return combine(reader.run(None, {"image": tensor(views)}))


def combine(outputs):
    """One reading from the reader's outputs for the tilted views of a frame."""
    present, stickers, _, pose = outputs
    present = present if present.min() >= 0 and present.max() <= 1 else 1 / (1 + np.exp(-present))
    stickers = probabilities(stickers)
    weight = present[:, :, None, None] + 1e-3
    stickers = (stickers * weight).sum(0) / weight.sum(0)
    return present.mean(0), stickers, pose[TILTS.index(0.0)]


def pack(present, stickers, pose):
    values = np.concatenate([present.ravel() * 255, stickers.ravel() * 255, (np.clip(pose.ravel(), -1, 1) + 1) * 127.5])
    return np.clip(np.rint(values), 0, 255).astype(np.uint8).tobytes()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clip")
    ap.add_argument("models")
    ap.add_argument("out")
    ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--end", type=float, default=1e9)
    ap.add_argument("--scramble", default="")
    ap.add_argument("--hold", default="")
    ap.add_argument("--moves", default="")
    ap.add_argument("--solved", action="store_true")
    ap.add_argument("--reader", help="a reader model to use instead of the one in MODELS_DIR")
    args = ap.parse_args()

    detector = session(os.path.join(args.models, "cube-detector.fp32.onnx"))
    reader = session(args.reader or os.path.join(args.models, "cube-reader.fp32.onnx"))
    finder = Finder(detector)
    video = cv2.VideoCapture(args.clip)
    if not video.isOpened():
        sys.exit(f"cannot open {args.clip}")
    video.set(cv2.CAP_PROP_POS_MSEC, max(0.0, args.start - 1) * 1000)

    at, data, frames, started = [], bytearray(), 0, time.time()
    while True:
        ok, frame = video.read()
        t = video.get(cv2.CAP_PROP_POS_MSEC) / 1000
        if not ok or t > args.end:
            break
        box = finder.find(frame)
        if t < args.start or box is None:
            continue
        frames += 1
        at.append(round((t - args.start) * 1000, 1))
        data += pack(*read_frame(reader, frame, box))
        if frames % 200 == 0:
            print(f"{frames} frames, {time.time() - started:.0f} s", flush=True)

    out = {
        "name": os.path.splitext(os.path.basename(args.out))[0],
        "scramble": args.scramble,
        "startHold": args.hold,
        "moves": args.moves,
        "endsSolved": args.solved,
        "at": at,
        "data": base64.b64encode(bytes(data)).decode("ascii"),
    }
    with open(args.out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, separators=(",", ":"))
        f.write("\n")
    print(f"done: {len(at)} frames in {time.time() - started:.0f} s, {os.path.getsize(args.out) / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
