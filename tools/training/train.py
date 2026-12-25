"""Fine-tune a reader on the owner's labelled frames: cubevision v7's, or one trained from it.

    clips/training/venv/Scripts/python -I tools/training/train.py clips --hold-out new-4 new-9 --check new-11 \
        [--start clips/models/reader-acer-60-any.onnx] [--favour dec23 mat]

Labels come from tools/training/labels.ts (clips/training/<clip>.labels.json), which
writes them only for exactly recovered solves. The pictures come from
tools/training/crops.py (clips/training/crops/<clip>.npz), so no video is needed. A sticker
is a training target only where its colour is known ("." is not) and the reader training
starts from calls it visible in that same varied view, on a face it calls present. The rest
only hold the new reader to the old one's idea of what is hidden. The held-out clips are
never trained on, nor are the checking clips, which choose the round to keep. --favour names
the clips, by the start of their names, that fill half of each round, so a few clips of a new
camera position or light are not drowned out by many older ones. Writes
clips/models/reader-<date>.onnx after each better round, and never over a file it did not
write. It takes any number of views per call (its first dimension is named batch).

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
from concurrent.futures import ThreadPoolExecutor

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
UNKNOWN = -1
WARM_UP = 100
CENTRES = torch.arange(54) % 9 == 4


def labelled_pictures(folder, labels, moving=True):
    """Yields (jpeg of the wide picture, stickers) for every labelled frame kept by crops.py."""
    frames = labels["labels"] + (labels.get("moving", []) if moving else [])
    wanted = crops.by_time((labels["start"] * 1000 + label["at"], label["stickers"]) for label in frames)
    for at, jpeg in crops.files(os.path.join(folder, "training", "crops", f"{labels['name']}.npz")):
        if (stickers := wanted(at)) is not None:
            yield jpeg.copy(), stickers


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


def spot(size, reach):
    """A soft-edged ellipse somewhere in the picture, 0 to 1."""
    mask = np.zeros((size, size), np.float32)
    centre = (random.randint(size // 5, 4 * size // 5), random.randint(size // 5, 4 * size // 5))
    axes = (random.randint(size // 24, int(size * reach)), random.randint(size // 24, int(size * reach)))
    cv2.ellipse(mask, centre, axes, random.uniform(0, 180), 0, 360, 1.0, -1)
    return cv2.GaussianBlur(mask, (0, 0), random.uniform(1, 8))[:, :, None]


def varied(wide):
    """A training view: the cube tilted, shifted, scaled, lit, blurred, glared on and covered a little differently."""
    crop = crops.view(
        wide,
        random.uniform(-28, 28),
        random.uniform(-0.06, 0.06),
        random.uniform(-0.06, 0.06),
        random.uniform(0.85, 1.15),
    ).astype(np.float32)
    size = crop.shape[0]
    if random.random() < 0.15:
        skin = np.array([110, 140, 190], np.float32) * random.uniform(0.4, 1.2)
        cover = spot(size, 0.12)
        crop = crop * (1 - cover) + skin * cover
    if random.random() < 0.3:
        glare = spot(size, 0.3) * random.uniform(0.1, 0.5)
        crop = crop * (1 - glare) + 255 * glare
    if random.random() < 0.3:
        length = random.uniform(2, 9)
        kernel = np.zeros((11, 11), np.float32)
        turn = random.uniform(0, np.pi)
        reach = np.array([np.cos(turn), np.sin(turn)]) * length / 2
        cv2.line(kernel, tuple(np.rint(5 - reach).astype(int).tolist()), tuple(np.rint(5 + reach).astype(int).tolist()), 1.0)
        crop = cv2.filter2D(crop, -1, kernel / kernel.sum())
    if random.random() < 0.15:
        small = cv2.resize(crop, None, fx=(f := random.uniform(0.4, 0.9)), fy=f, interpolation=cv2.INTER_AREA)
        crop = cv2.resize(small, (size, size), interpolation=cv2.INTER_LINEAR)
    if random.random() < 0.5:
        crop = 255 * np.clip(crop / 255, 0, 1) ** random.uniform(0.65, 1.5)
    crop *= random.uniform(0.75, 1.25) * np.array([random.uniform(0.92, 1.08) for _ in range(3)], np.float32)
    if random.random() < 0.3:
        crop += np.random.normal(0, random.uniform(2, 8), crop.shape).astype(np.float32)
    return np.clip(crop, 0, 255).astype(np.uint8)


def log_chances(stickers):
    """The reader's sticker output as (frames, 54, 7) log chances."""
    stickers = stickers.reshape(len(stickers), 54, 7)
    if float(stickers.detach().min()) >= 0 and float(stickers.detach().max()) <= 1.001:
        return torch.log(stickers.clamp_min(1e-6))
    return torch.log_softmax(stickers, dim=-1)


def visible(present, chances):
    """The stickers a reader sees: on a face it calls present, and more likely a colour than hidden."""
    if float(present.min()) < 0 or float(present.max()) > 1:
        present = torch.sigmoid(present)
    return (present.repeat_interleave(9, dim=1) > 0.5) & (chances.argmax(-1) != HIDDEN)


def drawn(groups, size):
    """The frames of one round: an equal part from each group, over again if a group is too small for its part."""
    order = []
    for group in groups:
        part = size // len(groups)
        while part > 0:
            take = random.sample(group, min(part, len(group)))
            order += take
            part -= len(take)
    random.shuffle(order)
    return order


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("clips", help="the clips folder: training/crops/, models/")
    ap.add_argument("--hold-out", required=True, nargs="+", help="clip names never trained on")
    ap.add_argument("--check", required=True, nargs="+", help="clips not trained on, to choose the best round by")
    ap.add_argument("--labels", default=None, help="folder of labels (default: CLIPS/training)")
    ap.add_argument("--models", default=None, help="cubevision v7 folder (default: CLIPS/models/cubevision-v7)")
    ap.add_argument("--start", default=None, help="the reader to start from (default: cubevision v7's)")
    ap.add_argument("--favour", nargs="*", default=[], help="starts of the names of the clips that fill half of each round")
    ap.add_argument("--whole", action="store_true", help="train only on frames labelled whole, not those near a turn")
    ap.add_argument("--epochs", type=int, default=4)
    ap.add_argument("--round", type=int, default=0, help="frames in a round (default: as many as there are)")
    ap.add_argument("--rate", type=float, default=3e-6)
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--out", default=None, help="the reader to write (default: CLIPS/models/reader-<date>.onnx)")
    args = ap.parse_args()
    out = args.out or os.path.join(args.clips, "models", f"reader-{datetime.date.today().isoformat()}.onnx")
    if os.path.exists(out):
        sys.exit(f"{out} is already there; give another name with --out")
    device = "cuda" if torch.cuda.is_available() else "cpu"
    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)

    source = args.start or os.path.join(args.models or os.path.join(args.clips, "models", "cubevision-v7"), "cube-reader.fp32.onnx")
    wides, colours, groups, checking = [], [], [[], []], {}
    for path in sorted(glob.glob(os.path.join(args.labels or os.path.join(args.clips, "training"), "*.labels.json"))):
        with open(path, encoding="utf-8") as f:
            labels = json.load(f)
        if labels["name"] in args.hold_out:
            continue
        to_check = labels["name"] in args.check
        start = len(wides)
        for jpeg, stickers in labelled_pictures(args.clips, labels, moving=not to_check and not args.whole):
            wides.append(jpeg)
            colours.append([UNKNOWN if c == "." else FACES.index(c) for c in stickers])
        found = list(range(start, len(wides)))
        if to_check:
            checking[labels["name"]] = found
        else:
            groups[any(labels["name"].startswith(name) for name in args.favour)].extend(found)
        print(f"{labels['name']}: {len(found)} labelled frames{' to check by' if to_check else ''}", flush=True)
    missing = [name for name in args.check if not checking.get(name)]
    if missing:
        sys.exit(f"no labelled frames for the checking clips {', '.join(missing)}")
    groups = [group for group in groups if group]
    if not groups:
        sys.exit("no labelled frames to train on")

    colours = torch.tensor(np.array(colours), dtype=torch.long)
    model, names = reader(source)
    model.to(device)
    teacher = copy.deepcopy(model).eval().requires_grad_(False)

    def batch_of(frames, change):
        images = threads.map(lambda i: change(cv2.imdecode(wides[i], cv2.IMREAD_COLOR)), frames)
        return torch.from_numpy(record.tensor(list(images))).to(device)

    def accuracy(which):
        """The share of colours right, on the stickers the starting reader calls visible."""
        model.eval()
        right = seen = 0
        with torch.no_grad():
            for begin in range(0, len(which), 32):
                chosen = which[begin : begin + 32]
                images = batch_of(chosen, crops.view)
                present, stickers, _, _ = teacher(images)
                truth = colours[chosen].to(device)
                mask = visible(present, log_chances(stickers)) & (truth != UNKNOWN) & ~CENTRES.to(device)
                guess = log_chances(model(images)[1])[..., :HIDDEN].argmax(-1)
                right += int(((guess == truth) & mask).sum())
                seen += int(mask.sum())
        model.train()
        return right / max(seen, 1)

    def checked():
        shares = {name: accuracy(frames) for name, frames in checking.items()}
        return sum(shares.values()) / len(shares), ", ".join(f"{name} {share:.4f}" for name, share in shares.items())

    with ThreadPoolExecutor(8) as threads:
        best, shown = checked()
        print(f"stickers right before: {shown}", flush=True)
        model.train()
        optimiser = torch.optim.AdamW(model.parameters(), lr=args.rate, weight_decay=1e-4)
        size = args.round or sum(len(group) for group in groups)
        steps = args.epochs * ((size + 15) // 16)
        schedule = torch.optim.lr_scheduler.LambdaLR(
            optimiser, lambda step: min(1, (step + 1) / WARM_UP) * 0.5 * (1 + np.cos(np.pi * step / steps))
        )
        for epoch in range(args.epochs):
            order = drawn(groups, size)
            total, batches = 0.0, 0
            for begin in range(0, len(order), 16):
                batch = order[begin : begin + 16]
                images = batch_of(batch, varied)
                truth = colours[batch].to(device)
                with torch.no_grad():
                    was_present, was_stickers, _, was_pose = teacher(images)
                    was = log_chances(was_stickers)
                    mask = visible(was_present, was) & (truth != UNKNOWN)
                present, stickers, _, pose = model(images)
                chances = log_chances(stickers)
                among = chances[..., :HIDDEN] - torch.logsumexp(chances[..., :HIDDEN], dim=-1, keepdim=True)
                picked = among.gather(-1, truth.clamp_min(0).unsqueeze(-1)).squeeze(-1)
                loss = -(picked * mask).sum() / mask.sum().clamp_min(1)
                hidden = (chances[..., HIDDEN].exp() - was[..., HIDDEN].exp()) ** 2
                loss = loss + hidden.mean()
                loss = loss + 0.1 * ((present - was_present) ** 2).mean() + 0.1 * ((pose - was_pose) ** 2).mean()
                optimiser.zero_grad()
                loss.backward()
                torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
                optimiser.step()
                schedule.step()
                total += float(loss.detach())
                batches += 1
            now, shown = checked()
            print(f"round {epoch + 1}: loss {total / batches:.4f}, stickers right: {shown}", flush=True)
            if now > best:
                best = now
                save(model, names, source, out)
                print(f"wrote {out}", flush=True)


def reader(path):
    """A reader as a torch model, and the name in its graph of each of its weights.

    Each weight is found by its value, before any training, so a weight that matches
    no initializer, or more than one, stops the run rather than being written to the wrong place.
    """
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


def save(model, names, source, out):
    """Writes the graph of the reader at `source` with the model's weights.

    A torch export would write the batch size it was traced with into the decoder's
    shapes, so the reader would take only that many views per call. The original graph
    takes any number, with its first dimension named batch on the input and every output.
    """
    graph = onnx.load(source)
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
    source = os.path.join(models, "cube-reader.fp32.onnx")
    model, names = reader(source)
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
    save(model, names, source, args.out)
    print(f"wrote {args.out}")


if __name__ == "__main__":
    if sys.argv[1:2] == ["reexport"]:
        reexport()
    else:
        main()
