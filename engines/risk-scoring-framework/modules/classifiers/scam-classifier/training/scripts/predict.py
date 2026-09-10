"""Classify text from the command line.

    uv run python -m training.scripts.predict "you have won a prize"
    echo "you have won a prize" | uv run python -m training.scripts.predict

Arguments are classified as given, one result each. With no arguments, each
non-empty line of stdin is classified separately.

This is the Python side of the inference contract made runnable. Milestone 7
compares its output against the TypeScript implementation, so the numbers it
prints are the reference, and `--json --explain` exists to make that diff cheap.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from training.src.dataset import NEGATIVE_LABEL, POSITIVE_LABEL
from training.src.evaluate import REPORTING_THRESHOLD
from training.src.model import load
from training.src.normalize import normalize

DEFAULT_MODEL = Path("training/artifacts/baseline")

# Contract section 10 divides the logit by a temperature before the sigmoid.
# 1.0 reduces that to a plain sigmoid, which is correct for an uncalibrated
# model. Milestone 9 fits the real value against the artifact that ships (D6),
# and from Milestone 5 both numbers are read from manifest.json rather than set
# here (D4).
UNCALIBRATED_TEMPERATURE = 1.0


def _read_inputs(texts: list[str]) -> list[str]:
    """Arguments if given, otherwise the non-empty lines of stdin."""
    if texts:
        return texts
    return [line.rstrip("\n") for line in sys.stdin if line.strip()]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("text", nargs="*", help="text to classify; omit to read stdin")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--threshold", type=float, default=REPORTING_THRESHOLD)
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

    inputs = _read_inputs(args.text)
    if not inputs:
        print("Nothing to classify.", file=sys.stderr)
        return 2

    pipeline, _ = load(args.model)
    probabilities = pipeline.predict_proba(inputs)[:, 1]

    for text, probability in zip(inputs, probabilities):
        label = POSITIVE_LABEL if probability >= args.threshold else NEGATIVE_LABEL
        if args.json:
            record = {
                "text": text,
                "probability": round(float(probability), 6),
                "label": label,
                "threshold": args.threshold,
                "temperature": UNCALIBRATED_TEMPERATURE,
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
