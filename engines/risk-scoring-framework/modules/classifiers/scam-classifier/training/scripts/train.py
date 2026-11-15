"""Fit a model on the train split.

    uv run python -m training.scripts.train                     # full feature set
    uv run python -m training.scripts.train --features word     # Milestone 3 baseline
    uv run python -m training.scripts.train \
        --vocabulary training/artifacts/pruning/vocab-20000.json --out training/artifacts/pruned

Reads the frozen corpus, fits on `train` only, and writes the model alongside the
corpus digest and split fingerprints that produced it. Each feature set has its
own output directory, so fitting one never overwrites the other and the two can
be compared by `evaluate --against`.

Validation and test are never touched here. Threshold selection and calibration
belong to Milestone 9, and a model that has seen its own test set is not a
baseline.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from training.src.dataset import TRAIN, DatasetError, read_jsonl, validate
from training.src.model import (
    DEFAULT_C_VALUES,
    DEFAULT_META_SCALE,
    FEATURE_SETS,
    FULL_FEATURES,
    WORD_FEATURES,
    TrainingMetadata,
    build_pipeline,
    corpus_digest,
    feature_counts,
    feature_space,
    labels_to_targets,
    read_vocabulary,
    save,
)
from training.src.splits import split_fingerprint

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")

# One directory per feature set. `baseline` keeps the name it was given in
# Milestone 3 because PROGRESS.md and the evaluate output already refer to it.
OUTPUT_DIRECTORIES = {
    WORD_FEATURES: Path("training/artifacts/baseline"),
    FULL_FEATURES: Path("training/artifacts/full"),
}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument(
        "--features",
        choices=FEATURE_SETS,
        default=FULL_FEATURES,
        help="word: the Milestone 3 baseline. full: word and char n-grams plus structure",
    )
    parser.add_argument(
        "--out",
        type=Path,
        default=None,
        help="defaults to the directory for the chosen feature set",
    )
    parser.add_argument(
        "--min-df",
        type=int,
        default=1,
        help="drop features seen in fewer than N training documents (default: 1, no pruning)",
    )
    parser.add_argument(
        "--vocabulary",
        type=Path,
        default=None,
        help="fit on this fixed vocabulary, as written by training.scripts.prune",
    )
    parser.add_argument(
        "--c-value",
        type=float,
        default=None,
        help="inverse regularization; defaults to the tuned value for the feature set",
    )
    parser.add_argument(
        "--meta-scale",
        type=float,
        default=DEFAULT_META_SCALE,
        help="metaFeatureScale, contract section 11 (default: 1.0, neutral)",
    )
    args = parser.parse_args(argv)
    out = args.out if args.out is not None else OUTPUT_DIRECTORIES[args.features]
    c_value = args.c_value if args.c_value is not None else DEFAULT_C_VALUES[args.features]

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

    vocabulary = None
    params: dict[str, object] = {"min_df": args.min_df, "C": c_value}
    if args.vocabulary is not None:
        if args.min_df != 1:
            print("--min-df has no effect with --vocabulary.", file=sys.stderr)
            return 2
        vocabulary, source = read_vocabulary(args.vocabulary)
        # Only present for a pruned fit, so an unpruned artifact records exactly
        # the params it always has.
        params["vocabulary"] = {
            "path": args.vocabulary.as_posix(),
            "sha256": corpus_digest(args.vocabulary),
            "keys": len(vocabulary),
            "source": source,
        }

    train_rows = [row for row in rows if row.split == TRAIN]
    if not train_rows:
        print(f"No rows in the {TRAIN!r} split.", file=sys.stderr)
        return 1

    targets = labels_to_targets(train_rows)
    print(f"features   {args.features}")
    scale_note = f", metaFeatureScale {args.meta_scale}" if args.features == FULL_FEATURES else ""
    print(f"settings   C {c_value:g}{scale_note}")
    if vocabulary is not None:
        print(f"vocabulary {len(vocabulary)} keys fixed by {args.vocabulary.as_posix()}")
    print(f"fitting    {len(train_rows)} rows, {sum(targets)} scam")

    pipeline = build_pipeline(
        features=args.features,
        min_df=args.min_df,
        c_value=c_value,
        meta_scale=args.meta_scale,
        vocabulary=vocabulary,
    )
    pipeline.fit([row.text for row in train_rows], targets)

    counts = feature_counts(pipeline)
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
        vocabulary_size=counts["text"],
        features=counts,
        feature_space=feature_space(features=args.features, meta_scale=args.meta_scale),
        params=params,
    )

    save(pipeline, metadata, out)
    print(f"vocabulary {counts['text']} text + {counts['meta']} structural = {counts['total']}")
    print(f"wrote      {out}")
    print()
    print("Next:")
    print(f"  uv run python -m training.scripts.evaluate --model {out.as_posix()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
