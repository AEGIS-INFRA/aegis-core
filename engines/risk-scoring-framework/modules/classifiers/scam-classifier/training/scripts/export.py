"""Export a fitted model as `model.fp32.onnx`, `model.int8.onnx`, `manifest.json` and its vocabulary.

    uv run python -m training.scripts.export
    uv run python -m training.scripts.export --model training/artifacts/pruned \
        --out training/artifacts/onnx

Writes the `MatMul -> Add -> logit` graph of contract section 9 in both
precisions and the manifest of contract section 11, checks each graph is
exactly that, and writes the vocabulary and IDF as readable JSON for the
TypeScript extractor. Prints each
file's size and sha256. The same model always exports to the same bytes.

`training.scripts.parity` then checks the exported graphs against the pipeline.
"""

from __future__ import annotations

import argparse
import hashlib
import sys
from pathlib import Path

from training.src.export import (
    IDF_FILE,
    MANIFEST_FILE,
    PRECISIONS,
    VOCAB_FILE,
    build_graph,
    build_manifest,
    check_graph,
    text_features,
    write_package,
)
from training.src.model import feature_counts, load

DEFAULT_MODEL = Path("training/artifacts/pruned")
DEFAULT_OUT = Path("training/artifacts/onnx")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args(argv)

    if not args.model.exists():
        print(f"No model at {args.model}. Fit the pruned model with:", file=sys.stderr)
        print(
            "  uv run python -m training.scripts.train \\\n"
            "      --vocabulary training/artifacts/pruning/vocab-20000.json --c-value 512 \\\n"
            "      --out training/artifacts/pruned",
            file=sys.stderr,
        )
        return 2

    pipeline, metadata = load(args.model)
    counts = feature_counts(pipeline)
    if counts != metadata["features"]:
        # The manifest is copied from metadata; the weights from the pipeline.
        # If they disagree the browser would assemble a vector of the wrong length.
        print(f"Pipeline has {counts}, metadata records {metadata['features']}.", file=sys.stderr)
        return 1

    models = {}
    for precision, name in PRECISIONS.items():
        models[name] = build_graph(pipeline, precision)
        check_graph(models[name], counts["total"])
    write_package(models, build_manifest(metadata), text_features(pipeline), args.out)

    print(f"Exported {args.model} -> {args.out}")
    print(f"{counts['text']} text + {counts['meta']} meta = {counts['total']} features")
    for name in (*PRECISIONS.values(), MANIFEST_FILE, VOCAB_FILE, IDF_FILE):
        data = (args.out / name).read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        print(f"  {name:<16} {len(data):>8,} bytes  {len(data) / 1024:>6.1f} KiB  {digest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
