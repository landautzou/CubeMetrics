"""Average the weights of readers trained from the same start, which can keep what each is good at.

    clips/training/venv/Scripts/python -I tools/training/average.py OUT.onnx READER.onnx READER.onnx...
"""

import os
import sys

import numpy as np
import onnx
from onnx import numpy_helper


def main():
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    out, *paths = sys.argv[1:]
    if os.path.exists(out):
        sys.exit(f"{out} is already there")
    models = [onnx.load(path) for path in paths]
    weights = [{init.name: numpy_helper.to_array(init) for init in model.graph.initializer} for model in models]
    if any(other.keys() != weights[0].keys() for other in weights):
        sys.exit("these readers do not have the same weights")
    for init in models[0].graph.initializer:
        values = [each[init.name] for each in weights]
        if values[0].dtype == np.float32:
            init.CopyFrom(numpy_helper.from_array(np.mean(values, 0, dtype=np.float64).astype(np.float32), init.name))
    onnx.save(models[0], out)
    print(f"wrote {out}")


if __name__ == "__main__":
    main()
