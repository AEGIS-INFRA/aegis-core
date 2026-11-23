"""Classify text from the command line.

    uv run python -m training.scripts.predict "you have won a prize"
    echo "you have won a prize" | uv run python -m training.scripts.predict

Arguments are classified as given, one result each. With no arguments, each
non-empty line of stdin is classified separately.

This is the Python side of the inference contract made runnable: the fitted
pipeline's FP32 weights, with temperature and threshold read from the exported
package's manifest (D4), so its labels use the same constants as the browser.
The browser runs the INT8 graph, so probabilities can differ from the page:
usually below 1e-5, but by up to about 0.02 on a few inputs. `calibrate`
reports what quantization costs.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from training.src.calibration import probabilities as calibrated
from training.src.dataset import NEGATIVE_LABEL, POSITIVE_LABEL
from training.src.export import MANIFEST_FILE
from training.src.model import load
from training.src.normalize import normalize

# The model the package is exported from, and the package itself: temperature
# and threshold belong to that pair, so both defaults move together.
DEFAULT_MODEL = Path("training/artifacts/pruned")
DEFAULT_PACKAGE = Path("training/artifacts/onnx")


def _read_inputs(texts: list[str]) -> list[str]:
    """Arguments if given, otherwise the non-empty lines of stdin."""
    if texts:
        return texts
    return [line.rstrip("\n") for line in sys.stdin if line.strip()]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("text", nargs="*", help="text to classify; omit to read stdin")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--package", type=Path, default=DEFAULT_PACKAGE, help="where manifest.json is")
    parser.add_argument("--json", action="store_true", help="one JSON object per line")
    parser.add_argument(
        "--explain",
        action="store_true",
        help="also show normText, the input the model actually sees",
    )
    args = parser.parse_args(argv)

    if not args.model.exists():
        print(f"No model at {args.model}. Fit one with:", file=sys.stderr)
        print("  uv run python -m training.scripts.train", file=sys.stderr)
        return 2

    manifest_path = args.package / MANIFEST_FILE
    if not manifest_path.exists():
        print(f"No {manifest_path}. Export and calibrate with:", file=sys.stderr)
        print("  uv run python -m training.scripts.export", file=sys.stderr)
        print("  uv run python -m training.scripts.calibrate", file=sys.stderr)
        return 2
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    temperature, threshold = manifest["temperature"], manifest["threshold"]

    inputs = _read_inputs(args.text)
    if not inputs:
        print("Nothing to classify.", file=sys.stderr)
        return 2

    pipeline, _ = load(args.model)
    probabilities = calibrated(pipeline.decision_function(inputs), temperature)

    for text, probability in zip(inputs, probabilities):
        label = POSITIVE_LABEL if probability >= threshold else NEGATIVE_LABEL
        if args.json:
            record = {
                "text": text,
                "probability": round(float(probability), 6),
                "label": label,
                "threshold": threshold,
                "temperature": temperature,
            }
            if args.explain:
                record["normText"] = normalize(text)
            print(json.dumps(record, ensure_ascii=False, sort_keys=True))
        else:
            print(f"{probability:.4f}  {label:10}  {text}")
            if args.explain:
                print(f"                      normText: {normalize(text)}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
