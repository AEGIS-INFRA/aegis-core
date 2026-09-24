"""Show which features drove a prediction.

    uv run python -m training.scripts.inspect "your message here"
    uv run python -m training.scripts.inspect --top 15 --model training/artifacts/full

Prints `normText`, the probability, and the features with the largest signed
contribution to the logit, where a contribution is the feature's value in the
assembled vector multiplied by its learned weight. That product is the honest
unit: a large weight on a feature this message does not contain decides nothing.

The block summary at the end is the reason this command exists. Contract section
6.3 normalizes the text block to unit norm and leaves the structural block
outside that norm, so the two halves can silently end up on different scales and
one of them can stop mattering. Reading a single prediction is the fastest way to
see that happening, and the Milestone 4 scale choice was made with this output
open.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np

from training.src.model import load, text_vectorizer
from training.src.normalize import normalize
from training.src.structural import STRUCTURAL_NAMES

DEFAULT_MODEL = Path("training/artifacts/full")
DEFAULT_TOP = 10

# Prefixes from features.py, plus the structural block, for the per-group summary.
GROUPS = (
    ("word unigrams", "w1:"),
    ("word bigrams", "w2:"),
    ("char 3-grams", "c3:"),
    ("char 4-grams", "c4:"),
    ("char 5-grams", "c5:"),
)


def _feature_names(pipeline) -> list[str]:
    """Index to feature key, for the whole assembled vector.

    Text keys come from the vectorizer's vocabulary, which maps key to index;
    that mapping *is* the contract's section 5 vocabulary order. Structural names
    follow at `[T, T+16)` in the order fixed by `STRUCTURAL_NAMES`.
    """
    vocabulary = text_vectorizer(pipeline).vocabulary_
    names = [""] * len(vocabulary)
    for key, index in vocabulary.items():
        names[index] = key
    if "features" in pipeline.named_steps:
        names.extend(STRUCTURAL_NAMES)
    return names


def _assembled_vector(pipeline, text: str) -> np.ndarray:
    """The feature vector the classifier actually sees, as a dense row."""
    if "features" in pipeline.named_steps:
        matrix = pipeline.named_steps["features"].transform([text])
    else:
        matrix = pipeline.named_steps["tfidf"].transform([text])
    return np.asarray(matrix.todense()).ravel() if hasattr(matrix, "todense") else np.asarray(matrix).ravel()


def _group_of(name: str, text_count: int, index: int) -> str:
    if index >= text_count:
        return "structural"
    for label, prefix in GROUPS:
        if name.startswith(prefix):
            return label
    return "other"


def _render(pipeline, names: list[str], text: str, *, top: int) -> str:
    classifier = pipeline.named_steps["clf"]
    weights = classifier.coef_[0]
    intercept = float(classifier.intercept_[0])

    vector = _assembled_vector(pipeline, text)
    contributions = vector * weights
    text_count = len(names) - (len(STRUCTURAL_NAMES) if "features" in pipeline.named_steps else 0)

    active = np.nonzero(vector)[0]
    order = active[np.argsort(-np.abs(contributions[active]))]

    lines = [f"text       {text}", f"normText   {normalize(text)}"]

    logit = float(contributions.sum() + intercept)
    probability = 1.0 / (1.0 + np.exp(-logit))
    lines.append(f"logit      {logit:+.4f}   probability {probability:.6f}")
    lines.append(f"active     {len(active)} of {len(names)} features")
    lines.append("")

    lines.append(f"Top {min(top, len(order))} contributions")
    lines.append(f"  {'contribution':>12}  {'value':>8}  {'weight':>8}  feature")
    for index in order[:top]:
        lines.append(
            f"  {contributions[index]:>+12.4f}  {vector[index]:>8.4f}  {weights[index]:>+8.4f}  "
            f"{names[index]}"
        )
    lines.append("")

    # The block summary. Sums are signed, so a block can be large and still net
    # to nothing; the absolute sum next to it says whether it is doing work.
    lines.append("By block")
    lines.append(f"  {'sum':>10}  {'|sum|':>10}  {'active':>7}  block")
    groups: dict[str, list[int]] = {}
    for index in active:
        groups.setdefault(_group_of(names[index], text_count, index), []).append(index)
    for label in [name for name, _ in GROUPS] + ["structural", "other"]:
        indices = groups.get(label)
        if not indices:
            continue
        values = contributions[indices]
        lines.append(
            f"  {values.sum():>+10.4f}  {np.abs(values).sum():>10.4f}  {len(indices):>7}  {label}"
        )
    lines.append(f"  {intercept:>+10.4f}  {abs(intercept):>10.4f}  {'':>7}  intercept")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("texts", nargs="*", help="messages to inspect; reads stdin when empty")
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--top", type=int, default=DEFAULT_TOP)
    args = parser.parse_args(argv)

    if not args.model.exists():
        print(f"No model at {args.model}. Fit one with:", file=sys.stderr)
        print("  uv run python -m training.scripts.train", file=sys.stderr)
        return 2

    texts = args.texts or [line.rstrip("\n") for line in sys.stdin if line.strip()]
    if not texts:
        print("Nothing to inspect.", file=sys.stderr)
        return 1

    pipeline, _ = load(args.model)
    names = _feature_names(pipeline)

    for position, text in enumerate(texts):
        if position:
            print()
            print("-" * 72)
            print()
        print(_render(pipeline, names, text, top=args.top))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
