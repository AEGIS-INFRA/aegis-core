"""Fit the baseline model on the train split.

    uv run python -m training.scripts.train

Reads the frozen corpus, fits on `train` only, and writes the model into
training/artifacts/baseline/ alongside the corpus digest and split fingerprints
that produced it.

Validation and test are never touched here. Threshold selection and calibration
belong to Milestone 9, and a baseline that has seen its own test set is not a
baseline.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from training.src.dataset import TRAIN, DatasetError, read_jsonl, validate
from training.src.model import (
    DEFAULT_C,
    TrainingMetadata,
    build_pipeline,
    corpus_digest,
    labels_to_targets,
    save,
)
from training.src.splits import split_fingerprint

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")
DEFAULT_OUTPUT = Path("training/artifacts/baseline")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument(
        "--min-df",
        type=int,
        default=1,
        help="drop features seen in fewer than N training documents (default: 1, no pruning)",
    )
    parser.add_argument("--c-value", type=float, default=DEFAULT_C)
    args = parser.parse_args(argv)

    if not args.corpus.exists():
        print(f"No corpus at {args.corpus}. Build it first with:", file=sys.stderr)
        print("  uv run python -m training.scripts.build_dataset", file=sys.stderr)
        return 2

    try:
        rows = read_jsonl(args.corpus)
        validate(rows)
    except DatasetError as error:
        print(f"Corpus is invalid:\n{error}", file=sys.stderr)
        return 1

    train_rows = [row for row in rows if row.split == TRAIN]
    if not train_rows:
        print(f"No rows in the {TRAIN!r} split.", file=sys.stderr)
        return 1

    targets = labels_to_targets(train_rows)
    print(f"fitting    {len(train_rows)} rows, {sum(targets)} scam")

    pipeline = build_pipeline(min_df=args.min_df, c_value=args.c_value)
    pipeline.fit([row.text for row in train_rows], targets)

    vocabulary_size = len(pipeline.named_steps["tfidf"].vocabulary_)
    metadata = TrainingMetadata(
        corpus_sha256=corpus_digest(args.corpus),
        corpus_rows=len(rows),
        train_rows=len(train_rows),
        train_positives=sum(targets),
        # Recorded so that a metric reported next milestone can be shown to come
        # from the same split membership, not a quietly reshuffled corpus.
        split_fingerprints={
            split: split_fingerprint(rows, split)
            for split in sorted({row.split for row in rows})
        },
        vocabulary_size=vocabulary_size,
        params={"min_df": args.min_df, "C": args.c_value},
    )

    save(pipeline, metadata, args.out)
    print(f"vocabulary {vocabulary_size} features")
    print(f"wrote      {args.out}")
    print()
    print("Next:")
    print("  uv run python -m training.scripts.evaluate")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
