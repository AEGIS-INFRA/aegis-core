"""Report baseline metrics against the length-only control.

    uv run python -m training.scripts.evaluate

Loads the fitted baseline, scores validation, test and the hard-negative set,
and prints the same numbers for a control that sees only message length.

Exits non-zero if the model was fitted on a different corpus than the one on
disk, so a stale metric cannot be reported as a current one.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from training.src.dataset import (
    HARD_NEGATIVE,
    TEST,
    TRAIN,
    VALIDATION,
    DatasetError,
    Row,
    read_jsonl,
    validate,
)
from training.src.evaluate import (
    REPORTING_THRESHOLD,
    render_at_threshold,
    render_control_comparison,
    render_threshold_free,
    score,
)
from training.src.model import build_length_control, corpus_digest, labels_to_targets, load

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")
DEFAULT_MODEL = Path("training/artifacts/baseline")

# docs/metrics.md section 3. Not enforced yet -- Milestone 12 owns this target --
# but printed next to the number so the gap is visible from the first report.
HARD_NEGATIVE_FPR_TARGET = 0.03

EVALUATION_SPLITS = (VALIDATION, TEST)


def _rows_in(rows: list[Row], split: str) -> list[Row]:
    return [row for row in rows if row.split == split]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--threshold", type=float, default=REPORTING_THRESHOLD)
    args = parser.parse_args(argv)

    if not args.corpus.exists():
        print(f"No corpus at {args.corpus}. Build it with build_dataset.", file=sys.stderr)
        return 2
    if not args.model.exists():
        print(f"No model at {args.model}. Fit one with:", file=sys.stderr)
        print("  uv run python -m training.scripts.train", file=sys.stderr)
        return 2

    try:
        rows = read_jsonl(args.corpus)
        validate(rows)
    except DatasetError as error:
        print(f"Corpus is invalid:\n{error}", file=sys.stderr)
        return 1

    pipeline, metadata = load(args.model)

    # A metric is only meaningful against the data it was fitted on. Comparing a
    # model to a corpus it never saw is the quiet way to report a wrong number.
    digest = corpus_digest(args.corpus)
    if metadata.get("corpus_sha256") != digest:
        print("Model was fitted on a different corpus.", file=sys.stderr)
        print(f"  model:  {metadata.get('corpus_sha256')}", file=sys.stderr)
        print(f"  corpus: {digest}", file=sys.stderr)
        print("Retrain with: uv run python -m training.scripts.train", file=sys.stderr)
        return 1

    control = build_length_control()
    train_rows = _rows_in(rows, TRAIN)
    control.fit([row.text for row in train_rows], labels_to_targets(train_rows))

    baseline_metrics = []
    control_metrics = []
    for split in EVALUATION_SPLITS:
        split_rows = _rows_in(rows, split)
        texts = [row.text for row in split_rows]
        targets = labels_to_targets(split_rows)
        baseline_metrics.append(
            score(
                pipeline.predict_proba(texts)[:, 1],
                targets,
                split=split,
                threshold=args.threshold,
            )
        )
        control_metrics.append(
            score(
                control.predict_proba(texts)[:, 1],
                targets,
                split=split,
                threshold=args.threshold,
            )
        )

    hard_rows = _rows_in(rows, HARD_NEGATIVE)
    hard = score(
        pipeline.predict_proba([row.text for row in hard_rows])[:, 1],
        labels_to_targets(hard_rows),
        split=HARD_NEGATIVE,
        threshold=args.threshold,
    )

    print(f"Baseline evaluation - {args.model}")
    print(f"{metadata['train_rows']} training rows, {metadata['vocabulary_size']} features")
    print(f"corpus {digest[:12]}...")
    print()
    print("Threshold-free")
    print(render_threshold_free(baseline_metrics))
    print()
    print(f"At threshold {args.threshold:.3f}")
    print(render_at_threshold(baseline_metrics, threshold=args.threshold))
    print()
    print(f"Hard negatives - {hard.rows} rows, all legitimate")
    target = f"target < {100 * HARD_NEGATIVE_FPR_TARGET:.0f}%"
    verdict = "meets" if hard.fpr < HARD_NEGATIVE_FPR_TARGET else "MISSES"
    print(f"  FPR at {args.threshold:.3f}: {100 * hard.fpr:.2f}%   {target} - {verdict}")
    print()
    print(f"Length-only control on {TEST} - is this measuring scam, or length?")
    print(render_control_comparison(baseline_metrics[-1], control_metrics[-1]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
