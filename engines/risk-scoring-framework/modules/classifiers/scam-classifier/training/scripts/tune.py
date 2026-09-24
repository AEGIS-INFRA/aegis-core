"""Choose `metaFeatureScale` and `C` for a feature set, against the validation split.

    uv run python -m training.scripts.tune
    uv run python -m training.scripts.tune --features word

Fits the text block once, then refits only the classifier for each candidate
setting, and reports validation metrics for the whole grid. Test is never
touched: the operating point of a knob chosen on test is a number about test.

`metaFeatureScale` exists because the two halves of the feature vector are on
different scales by construction. Contract section 6.3 L2-normalizes the text
block to unit norm; section 7 leaves the structural block at whatever log1p
produces, which for a 4,000-character message is 8.3. At scale 1.0 the sixteen
structural features carry several times the norm of the entire text block.

`C` is swept alongside it because the two are not independent. Adding character
n-grams triples the number of active features in a document, and L2 normalizing
across all of them shrinks every individual value -- so a `C` that regularized
the word-only baseline correctly is not the same `C` for the full feature space.
Comparing a tuned feature set against an untuned one measures the tuning.

Scale 0.0 is the text-only control: word and character n-grams with the
structural block zeroed. Without it a result cannot say which of the two Milestone
4 changes did the work.
"""

from __future__ import annotations

import argparse
import sys
import time
from itertools import product
from pathlib import Path

import numpy as np
from scipy import sparse

from training.src.dataset import (
    HARD_NEGATIVE,
    TRAIN,
    VALIDATION,
    DatasetError,
    Row,
    read_jsonl,
    validate,
)
from training.src.evaluate import REPORTING_THRESHOLD, score
from training.src.features import full_analyzer, word_analyzer
from training.src.model import (
    FULL_FEATURES,
    WORD_FEATURES,
    FEATURE_SETS,
    StructuralFeatures,
    build_classifier,
    build_text_vectorizer,
    labels_to_targets,
)
from training.src.report import render_table

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")

# Spanning two orders of magnitude around the point where the two block norms are
# equal, about 0.15 on this corpus. Wide enough that the shape of the curve is
# visible rather than just its best point.
DEFAULT_SCALES = (0.0, 0.05, 0.1, 0.2)

# Geometric. 1.0 is scikit-learn's default and the Milestone 3 baseline's value,
# kept in the grid so that every other number has something to be read against.
DEFAULT_C_VALUES = (1.0, 2.0, 4.0, 8.0)


def _rows_in(rows: list[Row], split: str) -> list[Row]:
    return [row for row in rows if row.split == split]


def _assemble(blocks, scale: float):
    """Text block beside the scaled structural block, exactly as FeatureUnion does it.

    `sparse.hstack` in this order is what `build_pipeline`'s union performs, so a
    setting chosen here holds when the real pipeline is refitted with it. Scale
    0.0 still appends the block, so the feature count does not change across the
    sweep and only the values do.
    """
    text_block, meta_block = blocks
    if meta_block is None:
        return text_block
    return sparse.hstack([text_block, meta_block * scale], format="csr")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--corpus", type=Path, default=DEFAULT_CORPUS)
    parser.add_argument("--features", choices=FEATURE_SETS, default=FULL_FEATURES)
    parser.add_argument("--min-df", type=int, default=1)
    parser.add_argument("--threshold", type=float, default=REPORTING_THRESHOLD)
    parser.add_argument("--scales", type=float, nargs="+", default=list(DEFAULT_SCALES))
    parser.add_argument("--c-values", type=float, nargs="+", default=list(DEFAULT_C_VALUES))
    args = parser.parse_args(argv)

    if not args.corpus.exists():
        print(f"No corpus at {args.corpus}. Build it with build_dataset.", file=sys.stderr)
        return 2

    try:
        rows = read_jsonl(args.corpus)
        validate(rows)
    except DatasetError as error:
        print(f"Corpus is invalid:\n{error}", file=sys.stderr)
        return 1

    train_rows = _rows_in(rows, TRAIN)
    validation_rows = _rows_in(rows, VALIDATION)
    hard_rows = _rows_in(rows, HARD_NEGATIVE)
    train_texts = [row.text for row in train_rows]
    train_targets = labels_to_targets(train_rows)

    full = args.features == FULL_FEATURES
    scales = args.scales if full else [0.0]

    started = time.time()
    analyzer = full_analyzer if full else word_analyzer
    vectorizer = build_text_vectorizer(analyzer, args.min_df)
    train_text = vectorizer.fit_transform(train_texts)
    print(f"feature set  {args.features}")
    print(f"text block   {train_text.shape[1]} features, fitted in {time.time() - started:.0f}s")

    structural = StructuralFeatures(scale=1.0)

    def blocks_for(texts: list[str], text_block=None):
        block = vectorizer.transform(texts) if text_block is None else text_block
        return (block, structural.transform(texts) if full else None)

    blocks = {
        TRAIN: blocks_for(train_texts, train_text),
        VALIDATION: blocks_for([row.text for row in validation_rows]),
        HARD_NEGATIVE: blocks_for([row.text for row in hard_rows]),
    }

    if full:
        text_block, meta_block = blocks[VALIDATION]
        text_norm = float(np.median(np.sqrt(text_block.multiply(text_block).sum(axis=1)).A1))
        meta_norm = float(np.median(np.linalg.norm(meta_block, axis=1)))
        print(f"block norms  text {text_norm:.3f}, structural {meta_norm:.3f} at scale 1.0")
        print(f"             equal-norm scale would be {text_norm / meta_norm:.3f}")
    print()

    validation_targets = labels_to_targets(validation_rows)
    hard_targets = labels_to_targets(hard_rows)

    results = []
    for scale, c_value in product(scales, args.c_values):
        started = time.time()
        classifier = build_classifier(c_value)
        classifier.fit(_assemble(blocks[TRAIN], scale), train_targets)

        metrics = score(
            classifier.predict_proba(_assemble(blocks[VALIDATION], scale))[:, 1],
            validation_targets,
            split=VALIDATION,
            threshold=args.threshold,
        )
        hard = score(
            classifier.predict_proba(_assemble(blocks[HARD_NEGATIVE], scale))[:, 1],
            hard_targets,
            split=HARD_NEGATIVE,
            threshold=args.threshold,
        )
        results.append((scale, c_value, metrics, hard))
        print(
            f"  scale {scale:<5} C {c_value:<5} PR-AUC {metrics.pr_auc:.4f}"
            f"  ({time.time() - started:.0f}s)"
        )

    print()
    print(f"Validation, threshold {args.threshold:.3f}")
    print(
        render_table(
            ("scale", "C", "PR-AUC", "ROC-AUC", "recall", "FPR", "hard-neg FPR"),
            [
                (
                    f"{scale:.2f}",
                    f"{c_value:g}",
                    f"{metrics.pr_auc:.4f}",
                    f"{metrics.roc_auc:.4f}",
                    f"{metrics.recall:.4f}",
                    f"{100 * metrics.fpr:.2f}%",
                    f"{100 * hard.fpr:.2f}%",
                )
                for scale, c_value, metrics, hard in results
            ],
        )
    )
    print()

    best = max(results, key=lambda item: item[2].pr_auc)
    best_scale, best_c, best_metrics, best_hard = best
    if full:
        control = max(
            (item for item in results if item[0] == 0.0),
            key=lambda item: item[2].pr_auc,
            default=None,
        )
        if control is not None:
            print(f"Text-only control, best over C: PR-AUC {control[2].pr_auc:.4f} at C {control[1]:g}")
            print(f"Structural features are worth {best_metrics.pr_auc - control[2].pr_auc:+.4f} PR-AUC.")
            print()

    print(f"Best validation PR-AUC at scale {best_scale:.2f}, C {best_c:g}:")
    print(f"  PR-AUC {best_metrics.pr_auc:.4f}, hard-negative FPR {100 * best_hard.fpr:.2f}%")
    print()
    print("Next, to fit and keep the artifact through the real pipeline:")
    command = f"  uv run python -m training.scripts.train --features {args.features} --c-value {best_c:g}"
    print(command + (f" --meta-scale {best_scale:g}" if full else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
