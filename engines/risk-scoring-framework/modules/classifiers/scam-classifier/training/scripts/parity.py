"""Check an exported ONNX model against the scikit-learn pipeline it came from.

    uv run python -m training.scripts.parity
    uv run python -m training.scripts.parity --model training/artifacts/pruned \
        --package training/artifacts/onnx

Builds feature vectors once, in Python, for every validation, test and
hard-negative row plus a handful of probes and edge cases. Scores them with
scikit-learn in float64 and with ONNX Runtime in float32, and reports how far
apart the logits, the probabilities, the labels and test PR-AUC land.

Probability and label use `temperature` and `threshold` from the package's
manifest, as the browser will.

This checks the graph only. Both sides see the same Python feature vectors;
whether TypeScript builds those vectors identically is Milestone 7.

Exits non-zero if the largest probability difference exceeds the tolerance, if
any label flips, or if test PR-AUC differs at four decimal places.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import onnxruntime as ort

from training.src.dataset import (
    HARD_NEGATIVE,
    TEST,
    VALIDATION,
    DatasetError,
    read_jsonl,
    validate,
)
from training.src.evaluate import score
from training.src.export import MANIFEST_FILE, MODEL_FILE, onnx_logits
from training.src.model import corpus_digest, labels_to_targets, load

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")
DEFAULT_MODEL = Path("training/artifacts/pruned")
DEFAULT_PACKAGE = Path("training/artifacts/onnx")

# float32 carries about seven significant digits, and the dot product is over a
# few hundred active features. A difference above this is a bug, not rounding.
PROBABILITY_TOLERANCE = 1e-5
PR_AUC_DECIMALS = 4

PARITY_SPLITS = (VALIDATION, TEST, HARD_NEGATIVE)

# Present-day scams of the kinds PROGRESS.md records both models missing, so the
# check covers mid-range probabilities and not only confident ones.
PROBES = (
    "Congratulations! You have won a FREE prize. Call now to claim.",
    "Your account has been suspended. Verify your details at http://secure-login.example.com",
    "Your parcel is held at customs. Pay the $2.99 fee to release it: www.parcel-fee.example",
    "Hi mum, this is my new number. Can you text me back on WhatsApp?",
)

# Inputs the contract calls out as valid states rather than errors: empty text
# and text with no in-vocabulary features both leave the text block all zeros
# (contract sections 2 and 6.3), so only bias and structure reach the logit.
EDGE_CASES = (
    "",
    "   \n\t  ",
    "ꙮꙮꙮ ꙮꙮꙮꙮ ꙮꙮ",
)


def _sigmoid(logits: np.ndarray, temperature: float) -> np.ndarray:
    """Contract section 10, in float64 so the comparison measures the graph alone."""
    return 1.0 / (1.0 + np.exp(-np.asarray(logits, dtype=np.float64) / temperature))


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--package", type=Path, default=DEFAULT_PACKAGE)
    args = parser.parse_args(argv)

    if not args.corpus.exists():
        print(f"No corpus at {args.corpus}. Build it with build_dataset.", file=sys.stderr)
        return 2
    if not args.model.exists():
        print(f"No model at {args.model}. Fit it with train --vocabulary.", file=sys.stderr)
        return 2
    if not (args.package / MODEL_FILE).exists():
        print(f"No {MODEL_FILE} in {args.package}. Export it with:", file=sys.stderr)
        print("  uv run python -m training.scripts.export", file=sys.stderr)
        return 2

    try:
        rows = read_jsonl(args.corpus)
        validate(rows)
    except DatasetError as error:
        print(f"Corpus is invalid:\n{error}", file=sys.stderr)
        return 1

    pipeline, metadata = load(args.model)
    if metadata.get("corpus_sha256") != corpus_digest(args.corpus):
        print("Model was fitted on a different corpus. Retrain it first.", file=sys.stderr)
        return 1

    manifest = json.loads((args.package / MANIFEST_FILE).read_text(encoding="utf-8"))
    temperature = manifest["temperature"]
    threshold = manifest["threshold"]
    session = ort.InferenceSession(
        str(args.package / MODEL_FILE), providers=["CPUExecutionProvider"]
    )

    groups: list[tuple[str, list[str], list[int] | None]] = []
    for split in PARITY_SPLITS:
        split_rows = [row for row in rows if row.split == split]
        groups.append((split, [row.text for row in split_rows], labels_to_targets(split_rows)))
    groups.append(("probes", list(PROBES), None))
    groups.append(("edge cases", list(EDGE_CASES), None))

    vectorize = pipeline.named_steps["features"]
    classifier = pipeline.named_steps["clf"]

    print(f"Parity - {args.model} against {args.package / MODEL_FILE}")
    print(f"temperature {temperature}, threshold {threshold}, tolerance {PROBABILITY_TOLERANCE:g}")
    print()
    header = f"{'group':<14}{'rows':>6}{'max |dlogit|':>15}{'p99 |dlogit|':>15}{'max |dp|':>12}{'flips':>7}"
    print(header)
    print("-" * len(header))

    worst_probability = 0.0
    total_flips = 0
    pr_auc_pair: tuple[float, float] | None = None
    for name, texts, targets in groups:
        features = vectorize.transform(texts)
        reference = classifier.decision_function(features)
        exported = onnx_logits(session, features)

        logit_gap = np.abs(reference - exported.astype(np.float64))
        reference_p = _sigmoid(reference, temperature)
        exported_p = _sigmoid(exported, temperature)
        probability_gap = float(np.max(np.abs(reference_p - exported_p)))
        flips = int(np.sum((reference_p >= threshold) != (exported_p >= threshold)))

        worst_probability = max(worst_probability, probability_gap)
        total_flips += flips
        print(
            f"{name:<14}{len(texts):>6}{np.max(logit_gap):>15.3e}"
            f"{np.percentile(logit_gap, 99):>15.3e}{probability_gap:>12.3e}{flips:>7}"
        )

        if name == TEST:
            pr_auc_pair = (
                score(reference_p, targets, split=name, threshold=threshold).pr_auc,
                score(exported_p, targets, split=name, threshold=threshold).pr_auc,
            )

    sklearn_auc, onnx_auc = pr_auc_pair
    auc_matches = round(sklearn_auc, PR_AUC_DECIMALS) == round(onnx_auc, PR_AUC_DECIMALS)
    print()
    print(f"Test PR-AUC   scikit-learn {sklearn_auc:.6f}   ONNX Runtime {onnx_auc:.6f}")
    print()

    failures = []
    if worst_probability > PROBABILITY_TOLERANCE:
        failures.append(f"max |dp| {worst_probability:.3e} exceeds {PROBABILITY_TOLERANCE:g}")
    if total_flips:
        failures.append(f"{total_flips} label(s) flipped at threshold {threshold}")
    if not auc_matches:
        failures.append(f"test PR-AUC differs at {PR_AUC_DECIMALS} decimals")

    if failures:
        print("FAIL")
        for failure in failures:
            print(f"  {failure}")
        return 1
    print("PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
