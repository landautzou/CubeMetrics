"""Make a review video of one solve: the kept cube pictures beside the named moves.

    clips/training/venv-gpu/Scripts/python -I tools/training/review.py \
        clips/training/crops/<clip>.npz clips/review/<clip>.names.json clips/review/<clip>.mp4 --start <start>

The move being made is highlighted, unsure moves are orange, and the video plays at half
speed unless --speed says otherwise. <start> is the clip's start in seconds, from
clips/training/<clip>.labels.json. Correct the moves in clips/review/<clip>.txt.
"""

import argparse
import json
import os
import sys

import cv2
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crops  # noqa: E402

SIDE = 640
PANEL = 720
FPS = 30
FONT = cv2.FONT_HERSHEY_SIMPLEX
WHITE = (255, 255, 255)
GREY = (150, 150, 150)
ORANGE = (40, 150, 255)
HIGHLIGHT = (0, 200, 255)
PER_LINE = 10


def panel(moves, current, seconds, title):
    image = np.full((SIDE, PANEL, 3), 24, np.uint8)
    cv2.putText(image, title, (16, 34), FONT, 0.7, GREY, 1, cv2.LINE_AA)
    cv2.putText(image, f"{seconds:6.2f} s", (16, 78), FONT, 1.1, WHITE, 2, cv2.LINE_AA)
    if 0 <= current < len(moves):
        now = moves[current]
        cv2.putText(image, f"move {current + 1}: {now['move']}", (300, 78), FONT, 1.1, HIGHLIGHT, 2, cv2.LINE_AA)
    first_line = max(0, current // PER_LINE - 6)
    y = 130
    for line in range(first_line, (len(moves) + PER_LINE - 1) // PER_LINE):
        if y > SIDE - 20:
            break
        cv2.putText(image, f"{line * PER_LINE + 1:3d}", (8, y), FONT, 0.5, GREY, 1, cv2.LINE_AA)
        x = 60
        for i in range(line * PER_LINE, min(len(moves), (line + 1) * PER_LINE)):
            text = moves[i]["move"]
            colour = WHITE if moves[i]["sure"] else ORANGE
            if i == current:
                (w, h), _ = cv2.getTextSize(text, FONT, 0.75, 2)
                cv2.rectangle(image, (x - 4, y - h - 6), (x + w + 4, y + 8), HIGHLIGHT, -1)
                colour = (0, 0, 0)
            cv2.putText(image, text, (x, y), FONT, 0.75, colour, 2, cv2.LINE_AA)
            x += 64
        y += 44
    return image


def writer(out, size):
    os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
    video = cv2.VideoWriter(out, cv2.VideoWriter_fourcc(*"mp4v"), FPS, size)
    if not video.isOpened():
        sys.exit(f"cannot write {out}")
    return video


def review(crops_path, names_path, out, start=0.0, speed=0.5):
    with open(names_path, encoding="utf-8") as f:
        names = json.load(f)
    moves = names["moves"]
    title = f"{names['name']}  ({names['outcome']}, {len(moves)} moves)"
    kept = list(crops.pictures(crops_path))
    if not kept:
        sys.exit(f"no pictures in {crops_path}")
    video = writer(out, (SIDE + PANEL, SIDE))
    step = 1000 * speed / FPS
    t, k, current, frames = kept[0][0], 0, -1, 0
    while t <= kept[-1][0]:
        while k + 1 < len(kept) and kept[k + 1][0] <= t:
            k += 1
        reading_time = t - start * 1000
        while current + 1 < len(moves) and moves[current + 1]["at"] <= reading_time:
            current += 1
        picture = cv2.resize(kept[k][1], (SIDE, SIDE), interpolation=cv2.INTER_CUBIC)
        video.write(np.hstack([picture, panel(moves, current, reading_time / 1000, title)]))
        frames += 1
        t += step
    video.release()
    print(f"{os.path.basename(out)}: {frames} frames, {len(moves)} moves", flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("crops")
    ap.add_argument("names")
    ap.add_argument("out")
    ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--speed", type=float, default=0.5)
    args = ap.parse_args()
    review(args.crops, args.names, args.out, args.start, args.speed)


if __name__ == "__main__":
    main()
