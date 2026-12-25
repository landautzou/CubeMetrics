r"""Keep only the cube from a recording, so the video itself can be deleted.

    python -I tools/training/crops.py keep clips/VIDEO.mp4 clips/training/crops/NAME.npz \
        [--from SECONDS] [--to SECONDS]
    python -I tools/training/crops.py read clips/training/crops/NAME.npz OLD.json OUT.json \
        [--start SECONDS] [--reader MODEL]

`keep` follows the cube as tools/readings/record.py does and stores one small picture
around it per frame, wide enough for the recorder's tilted views and for training's
shifts. --from and --to keep one solve of a longer video. The times kept stay the
video's own, so --from is also the start to give labels.ts. `read` runs a reader over those pictures and writes readings like record.py's,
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
FRAMES = 8
MODELS = os.path.join("clips", "models", "cubevision-v7")


def keep(video_path, out, models, begin=0.0, end=1e9):
    finder = record.Finder(record.session(os.path.join(models, "cube-detector.fp32.onnx")))
    video = cv2.VideoCapture(video_path)
    if not video.isOpened():
        sys.exit(f"cannot open {video_path}")
    if begin > 0:
        video.set(cv2.CAP_PROP_POS_MSEC, max(0.0, begin - 1) * 1000)
    at, pictures = [], []
    while True:
        ok, frame = video.read()
        t = video.get(cv2.CAP_PROP_POS_MSEC)
        if not ok or t > end * 1000:
            break
        box = finder.find(frame)
        if t < begin * 1000 or box is None:
            continue
        wide = record.square(frame, box[0], box[1], 1.5 * box[2] * WIDE / record.CROP, WIDE)
        at.append(round(t, 1))
        pictures.append(cv2.imencode(".jpg", wide, [cv2.IMWRITE_JPEG_QUALITY, 95])[1].ravel())
    ends = np.cumsum([len(p) for p in pictures])
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    np.savez(out, at=np.array(at), ends=ends, data=np.concatenate(pictures))
    print(f"{os.path.basename(out)}: {len(at)} frames, {os.path.getsize(out) / 1e6:.0f} MB", flush=True)


def by_time(pairs):
    """Looks up the value kept for a time in ms, forgiving the rounding between a clip's times and a video's."""
    kept = {round(at): value for at, value in pairs}
    return lambda at: next((kept[near] for near in (round(at), round(at) - 1, round(at) + 1) if near in kept), None)


def files(path):
    """Yields (time in ms, jpeg bytes) for every kept frame."""
    kept = np.load(path)
    data, begin = kept["data"], 0
    for at, end in zip(kept["at"], kept["ends"]):
        yield float(at), data[begin:end]
        begin = end


def pictures(path):
    """Yields (time in ms, wide picture) for every kept frame."""
    for at, jpeg in files(path):
        yield at, cv2.imdecode(jpeg, cv2.IMREAD_COLOR)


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
    each = len(record.TILTS)
    at, data, waiting = [], bytearray(), []

    def run():
        if not waiting:
            return
        outputs = reader.run(None, {"image": record.tensor(waiting)})
        for k in range(0, len(waiting), each):
            data.extend(record.pack(*record.combine([output[k : k + each] for output in outputs])))
        waiting.clear()

    for t, wide in pictures(path):
        t = round(t - start * 1000, 1)
        if t < 0 or t > last:
            continue
        at.append(t)
        waiting.extend(view(wide, tilt) for tilt in record.TILTS)
        if len(waiting) == FRAMES * each:
            run()
    run()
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
    k.add_argument("--from", dest="begin", type=float, default=0.0)
    k.add_argument("--to", dest="end", type=float, default=1e9)
    r = jobs.add_parser("read")
    r.add_argument("crops")
    r.add_argument("old")
    r.add_argument("out")
    r.add_argument("--reader", default=None)
    r.add_argument("--start", type=float, default=0.0)
    args = ap.parse_args()
    if args.job == "keep":
        keep(args.video, args.out, args.models, args.begin, args.end)
    else:
        reader = args.reader or os.path.join(args.models, "cube-reader.fp32.onnx")
        read(args.crops, args.old, args.out, reader, args.start)


if __name__ == "__main__":
    main()
