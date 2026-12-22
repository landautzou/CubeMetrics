r"""Keep only the cube from a recording, so the video itself can be deleted.

    python -I tools/training/crops.py keep clips/VIDEO.mp4 clips/training/crops/NAME.npz
    python -I tools/training/crops.py read clips/training/crops/NAME.npz OLD.json OUT.json \
        [--start SECONDS] [--reader MODEL]

`keep` follows the cube as tools/readings/record.py does and stores one small picture
around it per frame, wide enough for the recorder's tilted views and for training's
shifts. `read` runs a reader over those pictures and writes readings like record.py's,
for the same stretch of video as OLD.json (which began --start seconds in), taking the
scramble, hold and moves from it.
"""

import argparse
import base64
import json
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "readings"))
import record  # noqa: E402

WIDE = 320
MODELS = os.path.join("clips", "models", "cubevision-v7")


def keep(video_path, out, models):
    finder = record.Finder(record.session(os.path.join(models, "cube-detector.fp32.onnx")))
    video = cv2.VideoCapture(video_path)
    if not video.isOpened():
        sys.exit(f"cannot open {video_path}")
    at, pictures = [], []
    while True:
        ok, frame = video.read()
        if not ok:
            break
        t = video.get(cv2.CAP_PROP_POS_MSEC)
        box = finder.find(frame)
        if box is None:
            continue
        wide = record.square(frame, box[0], box[1], 1.5 * box[2] * WIDE / record.CROP, WIDE)
        at.append(round(t, 1))
        pictures.append(cv2.imencode(".jpg", wide, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].ravel())
    ends = np.cumsum([len(p) for p in pictures])
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    np.savez(out, at=np.array(at), ends=ends, data=np.concatenate(pictures))
    print(f"{os.path.basename(out)}: {len(at)} frames, {os.path.getsize(out) / 1e6:.0f} MB", flush=True)


def pictures(path):
    """Yields (time in ms, wide picture) for every kept frame."""
    kept = np.load(path)
    data, begin = kept["data"], 0
    for at, end in zip(kept["at"], kept["ends"]):
        yield float(at), cv2.imdecode(data[begin:end], cv2.IMREAD_COLOR)
        begin = end


def view(wide, tilt=0.0, dx=0.0, dy=0.0, scale=1.0):
    """The recorder's crop from a wide picture, optionally tilted, shifted (share of the crop) and scaled."""
    centre = WIDE / 2
    return record.square(
        wide, centre + dx * record.CROP, centre + dy * record.CROP, record.CROP * scale, record.CROP, tilt
    )


def read(path, old_path, out, reader_path, start=0.0):
    reader = record.session(reader_path)
    with open(old_path, encoding="utf-8") as f:
        readings = json.load(f)
    last = readings["at"][-1] + 0.2
    at, data = [], bytearray()
    for t, wide in pictures(path):
        t = round(t - start * 1000, 1)
        if t < 0 or t > last:
            continue
        views = record.tensor([view(wide, tilt) for tilt in record.TILTS])
        at.append(t)
        data += record.pack(*record.combine(reader.run(None, {"image": views})))
    readings.update(at=at, data=base64.b64encode(bytes(data)).decode("ascii"))
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(readings, f, separators=(",", ":"))
        f.write("\n")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--models", default=MODELS)
    jobs = ap.add_subparsers(dest="job", required=True)
    k = jobs.add_parser("keep")
    k.add_argument("video")
    k.add_argument("out")
    r = jobs.add_parser("read")
    r.add_argument("crops")
    r.add_argument("old")
    r.add_argument("out")
    r.add_argument("--reader", default=None)
    r.add_argument("--start", type=float, default=0.0)
    args = ap.parse_args()
    if args.job == "keep":
        keep(args.video, args.out, args.models)
    else:
        reader = args.reader or os.path.join(args.models, "cube-reader.fp32.onnx")
        read(args.crops, args.old, args.out, reader, args.start)


if __name__ == "__main__":
    main()
