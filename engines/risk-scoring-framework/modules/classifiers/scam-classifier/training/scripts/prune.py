"""Prune the text vocabulary: rank, select, rebuild, retrain and compare each count.

    uv run python -m training.scripts.prune
    uv run python -m training.scripts.prune --counts 20000 10000 --c-values 32 64

Ranks the text features of the large model (`training/artifacts/full` by default)
by coefficient magnitude. For each candidate count it keeps the top keys, rebuilds
the TF-IDF block on that vocabulary -- IDF and the L2 norm over the kept keys only
-- and retrains Logistic Regression for every `C` in the grid. `C` is chosen per
count on validation, because a model with a tenth of the features does not want
the regularization the full one did. Test and the hard-negative set are scored
only at the chosen `C`.

Each count's vocabulary is written to the output directory, so the one chosen at
the knee is refitted and kept through the real pipeline:

    uv run python -m training.scripts.train \
        --vocabulary training/artifacts/pruning/vocab-20000.json --c-value 512 \
        --out training/artifacts/pruned

Every document is analyzed once and the n-gram lists reused across the sweep;
the vectorizer is still refitted per count, so this is the same computation
`train --vocabulary` performs, not an approximation of it.

`metaFeatureScale` is held at the ranking model's value. Milestone 12 tunes it
again against the shipped artifact.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

from scipy import sparse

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
from training.src.evaluate import REPORTING_THRESHOLD, SplitMetrics, score
from training.src.features import full_analyzer
from training.src.model import (
    MODEL_FILE,
    StructuralFeatures,
    build_classifier,
    build_text_vectorizer,
    corpus_digest,
    feature_counts,
    labels_to_targets,
    load,
    text_vectorizer,
    write_vocabulary,
)
from training.src.prune import estimated_asset_bytes, rank_text_features, select
from training.src.report import render_table
from training.src.structural import STRUCTURAL_COUNT

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")
DEFAULT_MODEL = Path("training/artifacts/full")
DEFAULT_REFERENCE = Path("training/artifacts/word-tuned")
DEFAULT_OUT = Path("training/artifacts/pruning")

# Roadmap Milestone 5. 20,000 is the starting hypothesis, not the answer.
DEFAULT_COUNTS = (50_000, 40_000, 30_000, 25_000, 20_000, 15_000, 10_000)

# Geometric. A first sweep over 8-128 put five of seven counts on its upper edge,
# so the grid was moved up; with 1024 and 2048 also tried, no count preferred
# anything above 512. Fewer features want less regularization, not more.
DEFAULT_C_VALUES = (16.0, 32.0, 64.0, 128.0, 256.0, 512.0)

SPLITS = (TRAIN, VALIDATION, TEST, HARD_NEGATIVE)


def _analyzed(tokens: list[str]) -> list[str]:
    """The identity analyzer: documents arrive already split into feature keys."""
    return tokens


def _rows_in(rows: list[Row], split: str) -> list[Row]:
    return [row for row in rows if row.split == split]


def _score_model(pipeline, rows_by_split, threshold: float) -> dict[str, SplitMetrics]:
    """A fitted pipeline's metrics on the three evaluation splits, from raw text."""
    return {
        split: score(
            pipeline.predict_proba([row.text for row in rows_by_split[split]])[:, 1],
            labels_to_targets(rows_by_split[split]),
            split=split,
            threshold=threshold,
        )
        for split in (VALIDATION, TEST, HARD_NEGATIVE)
    }


def _row(name: str, c_value: float, metrics: dict[str, SplitMetrics], size: int) -> tuple[str, ...]:
    return (
        name,
        f"{c_value:g}",
        f"{metrics[VALIDATION].pr_auc:.4f}",
        f"{metrics[TEST].pr_auc:.4f}",
        f"{100 * metrics[HARD_NEGATIVE].fpr:.2f}%",
        f"{size / 1024:,.0f}",
    )


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--model", type=Path, default=DEFAULT_MODEL, help="the model to rank from")
    parser.add_argument(
        "--reference",
        type=Path,
        default=DEFAULT_REFERENCE,
        help="a model printed beside the sweep for comparison (default: word-tuned)",
    )
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--counts", type=int, nargs="+", default=list(DEFAULT_COUNTS))
    parser.add_argument("--c-values", type=float, nargs="+", default=list(DEFAULT_C_VALUES))
    parser.add_argument("--threshold", type=float, default=REPORTING_THRESHOLD)
    args = parser.parse_args(argv)

    for path in (args.corpus, args.model, args.reference):
        if not path.exists():
            print(f"Nothing at {path}. See CLAUDE.md, Commands, for how to build it.", file=sys.stderr)
            return 2

    try:
        rows = read_jsonl(args.corpus)
        validate(rows)
    except DatasetError as error:
        print(f"Corpus is invalid:\n{error}", file=sys.stderr)
        return 1

    started = time.time()
    model, metadata = load(args.model)
    reference, reference_metadata = load(args.reference)
    digest = corpus_digest(args.corpus)
    for path, fitted in ((args.model, metadata), (args.reference, reference_metadata)):
        if fitted.get("corpus_sha256") != digest:
            print(f"{path} was fitted on a different corpus.", file=sys.stderr)
            return 1
    if metadata["feature_space"]["featureSet"] != "full":
        print(f"{args.model} is not a full-feature model; there is nothing to prune.", file=sys.stderr)
        return 1
    meta_scale = float(metadata["feature_space"]["metaFeatureScale"])
    model_c = float(metadata["params"]["C"])
    print(f"loaded     {args.model} and {args.reference} in {time.time() - started:.0f}s")

    ranking = rank_text_features(model)
    counts = sorted({count for count in args.counts if count < len(ranking)}, reverse=True)
    source = {
        "model": args.model.as_posix(),
        "model_sha256": corpus_digest(args.model / MODEL_FILE),
        "ranking": "abs-coefficient",
        "ranked_keys": len(ranking),
    }
    print(f"ranked     {len(ranking)} text features by |coefficient|")

    rows_by_split = {split: _rows_in(rows, split) for split in SPLITS}
    targets = {split: labels_to_targets(rows_by_split[split]) for split in SPLITS}

    started = time.time()
    tokens = {split: [full_analyzer(row.text) for row in rows_by_split[split]] for split in SPLITS}
    structural = StructuralFeatures(scale=meta_scale)
    meta = {
        split: structural.transform([row.text for row in rows_by_split[split]]) for split in SPLITS
    }
    print(f"analyzed   {len(rows)} documents in {time.time() - started:.0f}s")

    started = time.time()
    unpruned = _score_model(model, rows_by_split, args.threshold)
    word = _score_model(reference, rows_by_split, args.threshold)
    print(f"scored     both reference models in {time.time() - started:.0f}s")
    print()

    results = []
    for count in counts:
        keys = select(ranking, count)
        write_vocabulary(keys, {**source, "count": count}, args.out / f"vocab-{count}.json")

        started = time.time()
        vectorizer = build_text_vectorizer(_analyzed, vocabulary=keys)
        vectorizer.fit(tokens[TRAIN])
        # Text block then structural block, in the order build_pipeline's union
        # produces, so a setting chosen here holds when train refits it.
        matrix = {
            split: sparse.hstack(
                [vectorizer.transform(tokens[split]), meta[split]], format="csr"
            )
            for split in SPLITS
        }

        best = None
        for c_value in args.c_values:
            classifier = build_classifier(c_value)
            classifier.fit(matrix[TRAIN], targets[TRAIN])
            validation = score(
                classifier.predict_proba(matrix[VALIDATION])[:, 1],
                targets[VALIDATION],
                split=VALIDATION,
                threshold=args.threshold,
            )
            if best is None or validation.pr_auc > best[2].pr_auc:
                best = (c_value, classifier, validation)

        c_value, classifier, validation = best
        metrics = {VALIDATION: validation}
        for split in (TEST, HARD_NEGATIVE):
            metrics[split] = score(
                classifier.predict_proba(matrix[split])[:, 1],
                targets[split],
                split=split,
                threshold=args.threshold,
            )
        size = estimated_asset_bytes(keys, STRUCTURAL_COUNT)
        results.append((count, c_value, metrics, size))
        print(
            f"  {count:>6} keys  best C {c_value:<5g} validation PR-AUC {validation.pr_auc:.4f}"
            f"  ({time.time() - started:.0f}s)"
        )

    unpruned_size = estimated_asset_bytes([key for key, _ in ranking], STRUCTURAL_COUNT)
    word_keys = list(text_vectorizer(reference).vocabulary_)
    word_size = estimated_asset_bytes(word_keys, feature_counts(reference)["meta"])

    table = render_table(
        ("text keys", "C", "val PR-AUC", "test PR-AUC", "hard-neg FPR", "est KiB"),
        [_row(f"{len(ranking)} (unpruned)", model_c, unpruned, unpruned_size)]
        + [_row(str(count), c_value, metrics, size) for count, c_value, metrics, size in results]
        + [
            _row(
                f"{len(word_keys)} ({args.reference.name})",
                float(reference_metadata["params"]["C"]),
                word,
                word_size,
            )
        ],
    )
    report = "\n".join(
        [
            f"Pruning sweep, ranked from {args.model.as_posix()}",
            f"corpus {digest[:12]}..., metaFeatureScale {meta_scale:g}, threshold {args.threshold:.3f}",
            f"C chosen per count on validation from {', '.join(f'{c:g}' for c in args.c_values)}",
            "est KiB: key bytes + FP32 IDF + FP32 weight per feature; for comparing rows only",
            "",
            table,
        ]
    )
    print()
    print(report)
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / "report.txt").write_text(report + "\n", encoding="utf-8", newline="")
    print()
    print(f"wrote      {len(results)} vocabularies and report.txt to {args.out.as_posix()}")
    print("Next, to keep the count at the knee:")
    print(
        f"  uv run python -m training.scripts.train --vocabulary "
        f"{args.out.as_posix()}/vocab-<count>.json --c-value <C> --out training/artifacts/pruned"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
