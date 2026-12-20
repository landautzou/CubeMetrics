"""Fine-tune a copy of cubevision v7's reader on the owner's labelled frames.

    clips/training/venv/Scripts/python -I tools/training/train.py clips --hold-out solve-2

Labels come from tools/training/labels.ts (clips/training/<clip>.labels.json), which
writes them only for exactly recovered solves. Each labelled frame is found again in
its video with the same box-following and crop as tools/readings/record.py. A sticker
is a training target only where the original reader called it visible, on a face it
called present; the rest are ignored. The held-out clip is never trained on. Writes clips/models/reader-<date>.onnx,
which takes exactly the recorder's three tilted views per call (its shapes are fixed).
"""

import argparse
import datetime
import glob
import json
import os
import random
import sys

import cv2
import numpy as np
import onnx
import torch
from onnx2torch import convert
from onnx2torch.node_converters.registry import add_converter
from onnx2torch.utils.common import OnnxToTorchModule, OperationConverterResult, onnx_mapping_from_node

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "readings"))
import record  # noqa: E402

FACES = "URFDLB"
HIDDEN = 6


def labelled_crops(folder, labels, detector):
    """Yields (crop, stickers) for every labelled frame, found as record.py finds it."""
    wanted = {label["at"]: label["stickers"] for label in labels["labels"]}
    finder = record.Finder(detector)
    video = cv2.VideoCapture(os.path.join(folder, labels["video"]))
    if not video.isOpened():
        sys.exit(f"cannot open {labels['video']}")
    start = labels["start"]
    video.set(cv2.CAP_PROP_POS_MSEC, max(0.0, start - 1) * 1000)
    last = max(wanted)
    while True:
        ok, frame = video.read()
        t = video.get(cv2.CAP_PROP_POS_MSEC) / 1000
        if not ok:
            break
        box = finder.find(frame)
        if t < start or box is None:
            continue
        at = round((t - start) * 1000, 1)
        if at in wanted:
            yield record.square(frame, box[0], box[1], 1.5 * box[2], record.CROP), wanted[at]
        if at >= last:
            break


class GridSample(torch.nn.Module, OnnxToTorchModule):
    """ONNX GridSample (opset 16), which onnx2torch does not convert, as torch's grid_sample."""

    def __init__(self, mode, padding_mode, align_corners):
        super().__init__()
        self.mode, self.padding_mode, self.align_corners = mode, padding_mode, align_corners

    def forward(self, image, grid):
        return torch.nn.functional.grid_sample(
            image, grid, mode=self.mode, padding_mode=self.padding_mode, align_corners=self.align_corners
        )


@add_converter(operation_type="GridSample", version=16)
def _grid_sample(node, graph):
    attributes = node.attributes
    module = GridSample(
        attributes.get("mode", "bilinear"),
        attributes.get("padding_mode", "zeros"),
        bool(attributes.get("align_corners", 0)),
    )
    return OperationConverterResult(torch_module=module, onnx_mapping=onnx_mapping_from_node(node))


def prepare(model):
    """Makes the reader convertible by onnx2torch, without changing what it computes.

    Its one If node only squeezes a dimension of size 1; its condition is true for
    every batch size (checked with onnxruntime at 1, 3 and 16), so the If is replaced
    by its then-branch. Every Clip gets constant limits and no empty ones.
    """
    graph = model.graph
    for node in list(graph.node):
        if node.op_type != "If":
            continue
        branch = next(a for a in node.attribute if a.name == "then_branch").g
        rename = {branch.output[0].name: node.output[0]}
        at = list(graph.node).index(node)
        graph.node.remove(node)
        for k, inner in enumerate(branch.node):
            copy = onnx.NodeProto()
            copy.CopyFrom(inner)
            for j, name in enumerate(copy.output):
                copy.output[j] = rename.get(name, name)
            graph.node.insert(at + k, copy)
    limits = {name for node in graph.node if node.op_type == "Clip" for name in node.input[1:] if name}
    for node in list(graph.node):
        if node.op_type == "Constant" and node.output[0] in limits:
            value = next(a for a in node.attribute if a.name == "value").t
            value.name = node.output[0]
            graph.initializer.append(value)
            graph.node.remove(node)
    for node in graph.node:
        if node.op_type != "Clip":
            continue
        while len(node.input) > 1 and not node.input[-1]:
            del node.input[-1]
        if len(node.input) == 3 and not node.input[1]:
            lowest = onnx.helper.make_tensor(f"{node.name}_lowest", onnx.TensorProto.FLOAT, [], [-3.4e38])
            graph.initializer.append(lowest)
            node.input[1] = lowest.name
    return model


def tilted(crop):
    angle = random.uniform(-20, 20)
    m = cv2.getRotationMatrix2D((crop.shape[1] / 2, crop.shape[0] / 2), angle, 1.0)
    out = cv2.warpAffine(crop, m, crop.shape[1::-1], flags=cv2.INTER_LINEAR, borderValue=(128, 128, 128))
    return np.clip(out.astype(np.float32) * random.uniform(0.8, 1.2), 0, 255).astype(np.uint8)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clips", help="the clips folder: videos, training/*.labels.json, models/")
    ap.add_argument("--hold-out", required=True, help="clip name never trained on")
    ap.add_argument("--models", default=None, help="cubevision v7 folder (default: CLIPS/models/cubevision-v7)")
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--rate", type=float, default=3e-5)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()
    random.seed(args.seed)
    torch.manual_seed(args.seed)

    models = args.models or os.path.join(args.clips, "models", "cubevision-v7")
    detector = record.session(os.path.join(models, "cube-detector.fp32.onnx"))
    original = record.session(os.path.join(models, "cube-reader.fp32.onnx"))

    crops, colours, masks, presents, poses = [], [], [], [], []
    for path in sorted(glob.glob(os.path.join(args.clips, "training", "*.labels.json"))):
        with open(path, encoding="utf-8") as f:
            labels = json.load(f)
        if labels["name"] == args.hold_out:
            continue
        found = 0
        for crop, stickers in labelled_crops(args.clips, labels, detector):
            present, chances, _, pose = original.run(None, {"image": record.tensor([crop])})
            seen_face = present if present.min() >= 0 and present.max() <= 1 else 1 / (1 + np.exp(-present))
            visible = record.probabilities(chances[0]).reshape(54, 7).argmax(-1) != HIDDEN
            seen = visible & (np.repeat(seen_face[0], 9) > 0.5)
            crops.append(crop)
            colours.append([FACES.index(c) for c in stickers])
            masks.append(seen)
            presents.append(present[0])
            poses.append(pose[0])
            found += 1
        print(f"{labels['name']}: {found} of {len(labels['labels'])} labelled frames found", flush=True)
    if not crops:
        sys.exit("no labelled frames to train on")

    colours = torch.tensor(np.array(colours), dtype=torch.long)
    masks = torch.tensor(np.array(masks), dtype=torch.bool)
    presents = torch.tensor(np.array(presents), dtype=torch.float32)
    poses = torch.tensor(np.array(poses), dtype=torch.float32)

    model = convert(prepare(onnx.load(os.path.join(models, "cube-reader.fp32.onnx"))))
    def accuracy():
        model.eval()
        right = seen = 0
        with torch.no_grad():
            for begin in range(0, len(crops), 32):
                chosen = list(range(begin, min(begin + 32, len(crops))))
                _, stickers, _, _ = model(torch.from_numpy(record.tensor([crops[i] for i in chosen])))
                guess = stickers.reshape(len(chosen), 54, 7).argmax(-1)
                mask = masks[chosen]
                right += int(((guess == colours[chosen]) & mask).sum())
                seen += int(mask.sum())
        model.train()
        return right / max(seen, 1)

    print(f"training frames, stickers right before: {accuracy():.3f}", flush=True)
    model.train()
    optimiser = torch.optim.AdamW(model.parameters(), lr=args.rate, weight_decay=1e-4)
    order = list(range(len(crops)))
    for epoch in range(args.epochs):
        random.shuffle(order)
        total, batches = 0.0, 0
        for begin in range(0, len(order), 16):
            batch = order[begin : begin + 16]
            images = torch.from_numpy(record.tensor([tilted(crops[i]) for i in batch]))
            present, stickers, _, pose = model(images)
            stickers = stickers.reshape(len(batch), 54, 7)
            if float(stickers.min()) >= 0 and float(stickers.max()) <= 1.001:
                log_chances = torch.log(stickers.clamp_min(1e-6))
            else:
                log_chances = torch.log_softmax(stickers, dim=-1)
            picked = log_chances.gather(-1, colours[batch].unsqueeze(-1)).squeeze(-1)
            mask = masks[batch]
            loss = -(picked * mask).sum() / mask.sum().clamp_min(1)
            loss = loss + 0.1 * ((present - presents[batch]) ** 2).mean() + 0.1 * ((pose - poses[batch]) ** 2).mean()
            optimiser.zero_grad()
            loss.backward()
            optimiser.step()
            total += float(loss)
            batches += 1
        print(f"epoch {epoch + 1}: loss {total / batches:.4f}, stickers right {accuracy():.3f}", flush=True)

    model.eval()
    out = os.path.join(args.clips, "models", f"reader-{datetime.date.today().isoformat()}.onnx")
    torch.onnx.export(
        model,
        (torch.zeros(len(record.TILTS), 3, record.CROP, record.CROP),),
        out,
        input_names=["image"],
        output_names=["present", "stickers", "turning", "orientation"],
        opset_version=17,
        dynamo=False,
    )
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
