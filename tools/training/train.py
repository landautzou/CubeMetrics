"""Fine-tune a copy of cubevision v7's reader on the owner's labelled frames.

    clips/training/venv/Scripts/python -I tools/training/train.py clips --hold-out new-4 new-9 --check new-11

Labels come from tools/training/labels.ts (clips/training/<clip>.labels.json), which
writes them only for exactly recovered solves. The pictures come from
tools/training/crops.py (clips/training/crops/<clip>.npz), so no video is needed. A sticker
is a training target only where the original reader called it visible, on a face it
called present; the rest are ignored. The held-out clips are never trained on, nor is the checking clip, which
chooses the round to keep. Writes clips/models/reader-<date>.onnx after each better round,
which takes any number of views per call (its first dimension is named batch).

    clips/training/venv/Scripts/python -I tools/training/train.py reexport clips/models/reader-acer-60.onnx clips/models/reader-acer-60-any.onnx

converts a reader written when the shapes were fixed at three views into one that takes any number.
"""

import argparse
import copy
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

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "..", "readings")]
import crops  # noqa: E402
import record  # noqa: E402

FACES = "URFDLB"
HIDDEN = 6


def labelled_pictures(folder, labels):
    """Yields (wide picture, stickers) for every labelled frame kept by crops.py."""
    wanted = {round(labels["start"] * 1000 + label["at"], 1): label["stickers"] for label in labels["labels"]}
    for at, wide in crops.pictures(os.path.join(folder, "training", "crops", f"{labels['name']}.npz")):
        if at in wanted:
            yield wide, wanted[at]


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


def varied(wide):
    """A training view: the cube tilted, shifted, scaled and lit a little differently each time."""
    crop = crops.view(
        wide,
        random.uniform(-25, 25),
        random.uniform(-0.06, 0.06),
        random.uniform(-0.06, 0.06),
        random.uniform(0.88, 1.12),
    ).astype(np.float32)
    crop *= random.uniform(0.75, 1.25) * np.array([random.uniform(0.93, 1.07) for _ in range(3)], np.float32)
    if random.random() < 0.3:
        crop += np.random.normal(0, random.uniform(2, 8), crop.shape).astype(np.float32)
    return np.clip(crop, 0, 255).astype(np.uint8)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clips", help="the clips folder: videos, training/*.labels.json, models/")
    ap.add_argument("--hold-out", required=True, nargs="+", help="clip names never trained on")
    ap.add_argument("--check", required=True, help="a clip not trained on, to choose the best round by")
    ap.add_argument("--models", default=None, help="cubevision v7 folder (default: CLIPS/models/cubevision-v7)")
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--rate", type=float, default=3e-6)
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args()
    device = "cuda" if torch.cuda.is_available() else "cpu"
    random.seed(args.seed)
    torch.manual_seed(args.seed)

    models = args.models or os.path.join(args.clips, "models", "cubevision-v7")
    original = record.session(os.path.join(models, "cube-reader.fp32.onnx"))

    wides, colours, masks, checking = [], [], [], []
    for path in sorted(glob.glob(os.path.join(args.clips, "training", "*.labels.json"))):
        with open(path, encoding="utf-8") as f:
            labels = json.load(f)
        if labels["name"] in args.hold_out:
            continue
        found = 0
        start = len(wides)
        for wide, stickers in labelled_pictures(args.clips, labels):
            present, chances, _, _ = original.run(None, {"image": record.tensor([crops.view(wide)])})
            seen_face = present if present.min() >= 0 and present.max() <= 1 else 1 / (1 + np.exp(-present))
            visible = record.probabilities(chances[0]).reshape(54, 7).argmax(-1) != HIDDEN
            seen = visible & (np.repeat(seen_face[0], 9) > 0.5)
            wides.append(wide)
            colours.append([FACES.index(c) for c in stickers])
            masks.append(seen)
            found += 1
        if labels["name"] == args.check:
            checking = list(range(start, len(wides)))
        print(f"{labels['name']}: {found} of {len(labels['labels'])} labelled frames found", flush=True)
    if not wides:
        sys.exit("no labelled frames to train on")

    colours = torch.tensor(np.array(colours), dtype=torch.long)
    masks = torch.tensor(np.array(masks), dtype=torch.bool)

    model, names = reader(models)
    model.to(device)
    teacher = copy.deepcopy(model).eval().requires_grad_(False)

    if not checking:
        sys.exit(f"no labelled frames for the checking clip {args.check}")
    training = [i for i in range(len(wides)) if i not in set(checking)]

    def accuracy(which):
        model.eval()
        right = seen = 0
        with torch.no_grad():
            for begin in range(0, len(which), 32):
                chosen = which[begin : begin + 32]
                _, stickers, _, _ = model(torch.from_numpy(record.tensor([crops.view(wides[i]) for i in chosen])).to(device))
                guess = stickers.reshape(len(chosen), 54, 7).argmax(-1).cpu()
                mask = masks[chosen]
                right += int(((guess == colours[chosen]) & mask).sum())
                seen += int(mask.sum())
        model.train()
        return right / max(seen, 1)

    best = accuracy(checking)
    print(f"stickers right before: training {accuracy(training):.3f}, {args.check} {best:.3f}", flush=True)
    model.train()
    optimiser = torch.optim.AdamW(model.parameters(), lr=args.rate, weight_decay=1e-4)
    order = list(training)
    steps = args.epochs * ((len(order) + 15) // 16)
    schedule = torch.optim.lr_scheduler.LambdaLR(optimiser, lambda step: 0.5 * (1 + np.cos(np.pi * step / steps)))
    out = os.path.join(args.clips, "models", f"reader-{datetime.date.today().isoformat()}.onnx")
    for epoch in range(args.epochs):
        random.shuffle(order)
        total, batches = 0.0, 0
        for begin in range(0, len(order), 16):
            batch = order[begin : begin + 16]
            images = torch.from_numpy(record.tensor([varied(wides[i]) for i in batch])).to(device)
            with torch.no_grad():
                was_present, _, _, was_pose = teacher(images)
            present, stickers, _, pose = model(images)
            stickers = stickers.reshape(len(batch), 54, 7)
            if float(stickers.min()) >= 0 and float(stickers.max()) <= 1.001:
                log_chances = torch.log(stickers.clamp_min(1e-6))
            else:
                log_chances = torch.log_softmax(stickers, dim=-1)
            picked = log_chances.gather(-1, colours[batch].to(device).unsqueeze(-1)).squeeze(-1)
            mask = masks[batch].to(device)
            loss = -(picked * mask).sum() / mask.sum().clamp_min(1)
            loss = loss + 0.1 * ((present - was_present) ** 2).mean() + 0.1 * ((pose - was_pose) ** 2).mean()
            optimiser.zero_grad()
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimiser.step()
            schedule.step()
            total += float(loss)
            batches += 1
        now = accuracy(checking)
        print(
            f"round {epoch + 1}: loss {total / batches:.4f}, stickers right: training {accuracy(training):.3f}, "
            f"{args.check} {now:.3f}",
            flush=True,
        )
        if now > best:
            best = now
            save(model, names, models, out)
            print(f"wrote {out}", flush=True)
        model.train()


def reader(models):
    """The original reader as a torch model, and the name in its graph of each of its weights.

    Each weight is found by its value, before any training, so a weight that matches
    no initializer, or more than one, stops the run rather than being written to the wrong place.
    """
    path = os.path.join(models, "cube-reader.fp32.onnx")
    model = convert(prepare(onnx.load(path)))
    by_shape = {}
    for init in onnx.load(path).graph.initializer:
        by_shape.setdefault(tuple(init.dims), []).append((init.name, onnx.numpy_helper.to_array(init)))
    names = {}
    for name, param in model.named_parameters():
        value = param.detach().numpy()
        found = [init for init, array in by_shape.get(value.shape, []) if np.array_equal(array, value)]
        if len(found) != 1:
            sys.exit(f"the reader's weight {name} matches {len(found)} initializers in {path}, not one")
        names[name] = found[0]
    return model, names


def save(model, names, models, out):
    """Writes the original reader's graph with the model's weights.

    A torch export would write the batch size it was traced with into the decoder's
    shapes, so the reader would take only that many views per call. The original graph
    takes any number, with its first dimension named batch on the input and every output.
    """
    graph = onnx.load(os.path.join(models, "cube-reader.fp32.onnx"))
    params = dict(model.named_parameters())
    values = {names[name]: param.detach().cpu().numpy().astype(np.float32) for name, param in params.items()}
    for init in graph.graph.initializer:
        if init.name in values:
            init.CopyFrom(onnx.numpy_helper.from_array(values[init.name], init.name))
    onnx.save(graph, out)


def reexport():
    """Writes a trained reader again so it takes any number of views per call.

    Readers written before this took exactly three views, as the torch export fixed the
    batch size in their shapes. Their weights keep the torch model's names, so each is
    loaded by name into the original reader converted as for training, then saved.
    """
    ap = argparse.ArgumentParser(description=reexport.__doc__)
    ap.add_argument("job", choices=["reexport"])
    ap.add_argument("trained", help="a reader written by train.py")
    ap.add_argument("out", help="where to write the reader that takes any batch size")
    ap.add_argument("--models", default=None, help="cubevision v7 folder (default: cubevision-v7 beside TRAINED)")
    args = ap.parse_args()
    models = args.models or os.path.join(os.path.dirname(os.path.abspath(args.trained)), "cubevision-v7")
    model, names = reader(models)
    weights = {init.name: init for init in onnx.load(args.trained).graph.initializer}
    with torch.no_grad():
        for name, param in model.named_parameters():
            weight = weights.get(name, weights.get(names[name]))
            if weight is None:
                sys.exit(f"{args.trained} has no weight {name}")
            value = torch.from_numpy(onnx.numpy_helper.to_array(weight).copy())
            if value.shape != param.shape:
                sys.exit(f"{name} is {tuple(value.shape)} in {args.trained}, not {tuple(param.shape)}")
            param.copy_(value)
    save(model, names, models, args.out)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    if sys.argv[1:2] == ["reexport"]:
        reexport()
    else:
        main()
