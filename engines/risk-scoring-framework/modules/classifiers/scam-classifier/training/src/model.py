"""The models: TF-IDF over contract text features, then Logistic Regression.

Two feature sets, both fitted by the same code so that either can be reproduced
from the current tree:

- `word` — the Milestone 3 baseline. Word unigrams and bigrams only. The
  reference every later milestone is measured against, which it can only be if it
  stays refittable.
- `full` — Milestone 4. Word and character n-grams in one vocabulary, plus the
  sixteen structural features appended outside the L2 boundary.

The vectorizer settings are not free choices. Contract section 6 fixes raw-count
term frequency, scikit-learn's smoothed IDF, and L2 normalization, so that the
IDF values exported later match what training computed.

Neither model does any size or latency work. That is Milestones 5, 11 and 13.
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
from sklearn.base import BaseEstimator, TransformerMixin
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import FeatureUnion, Pipeline
from sklearn.preprocessing import FunctionTransformer

from training.src.dataset import POSITIVE_LABEL, Row
from training.src.features import CHAR_SIZES, full_analyzer, word_analyzer
from training.src.structural import STRUCTURAL_COUNT, structural_features

MODEL_FILE = "model.joblib"
METADATA_FILE = "metadata.json"

# Inverse regularization strength. 1.0 is scikit-learn's default and what the
# Milestone 3 baseline was fitted with.
DEFAULT_C = 1.0

# lbfgs over liblinear because liblinear's dual solver introduces run-to-run
# variation; the baseline has to be reproducible before it is anything else.
SOLVER = "lbfgs"
MAX_ITER = 1000

# `metaFeatureScale` from contract section 11, chosen by `training.scripts.tune`
# against validation. Re-derive it with that command rather than editing it here.
#
# 1.0 is emphatically not the neutral value it looks like. The text block is
# L2-normalized to unit norm by definition (contract section 6.3) and the
# structural block is normalized by nothing at all -- log1p of a 4,000-character
# message is 8.3 -- so at 1.0 the sixteen structural features carried 6.8x the
# norm of the entire text block and the model stopped being a text classifier.
# Equalizing the two norms would be 0.147; validation prefers slightly less
# structure than that. Milestone 12 tunes it again against the shipped artifact.
DEFAULT_META_SCALE = 0.1

WORD_FEATURES = "word"
FULL_FEATURES = "full"
FEATURE_SETS = (WORD_FEATURES, FULL_FEATURES)

# Default C per feature set, both chosen by `training.scripts.tune` on validation
# except `word`, which is deliberately frozen at scikit-learn's default.
#
# The Milestone 3 baseline artifact *is* the word model at C = 1.0; changing this
# default would silently redefine the reference every later milestone is compared
# against, and the artifact would stop refitting byte-identically. The tuned word
# model, C = 32, is a separate thing and is produced explicitly with --c-value.
#
# `full` carries its tuned value because nothing downstream is pinned to an
# untuned version of it.
DEFAULT_C_VALUES = {WORD_FEATURES: DEFAULT_C, FULL_FEATURES: 64.0}

# Contract section 3. Recorded in the manifest as `wordNgrams`; the sizes
# themselves are fixed inside `features.word_ngrams`.
WORD_SIZES: tuple[int, ...] = (1, 2)


@dataclass(frozen=True, slots=True)
class TrainingMetadata:
    """What the model was fitted on, recorded so a metric can be traced to data."""

    corpus_sha256: str
    corpus_rows: int
    train_rows: int
    train_positives: int
    split_fingerprints: dict[str, str]
    vocabulary_size: int
    features: dict[str, int]
    feature_space: dict[str, object]
    params: dict[str, object]

    def to_json(self) -> str:
        return json.dumps(
            {
                "corpus_sha256": self.corpus_sha256,
                "corpus_rows": self.corpus_rows,
                "train_rows": self.train_rows,
                "train_positives": self.train_positives,
                "split_fingerprints": self.split_fingerprints,
                "vocabulary_size": self.vocabulary_size,
                "features": self.features,
                "feature_space": self.feature_space,
                "params": self.params,
            },
            indent=2,
            sort_keys=True,
        )


class StructuralFeatures(BaseEstimator, TransformerMixin):
    """The sixteen structural features as a dense block, scaled by `metaFeatureScale`.

    Stateless: `fit` sees data and learns nothing, because contract section 7
    defines every feature as a function of one message alone. There is
    deliberately no standardization step either — a mean and variance fitted on
    this corpus would be silent extra state the browser has to be told about, and
    the log1p and ratio transforms already bound the values.

    The scale is applied here, at the one place the block exists as a block.
    """

    def __init__(self, scale: float = DEFAULT_META_SCALE) -> None:
        self.scale = scale

    def fit(self, texts: list[str], targets: list[int] | None = None) -> "StructuralFeatures":
        return self

    def transform(self, texts: list[str]) -> np.ndarray:
        block = np.array([structural_features(text) for text in texts], dtype=np.float64)
        return block * self.scale


def build_classifier(c_value: float = DEFAULT_C) -> LogisticRegression:
    """Logistic Regression, identical across both feature sets.

    `class_weight` is left at None despite the corpus being 21.3% scam. Balancing
    would distort the predicted probabilities, and the headline metric is PR-AUC,
    which is threshold-free and does not need it. Calibration is Milestone 9's
    job and is fitted against the artifact that ships (D6).
    """
    return LogisticRegression(solver=SOLVER, max_iter=MAX_ITER, C=c_value)


def build_text_vectorizer(
    analyzer, min_df: int = 1, vocabulary: list[str] | None = None
) -> TfidfVectorizer:
    """TF-IDF with the settings contract section 6 fixes.

    The analyzer bypasses scikit-learn's own lowercasing and `token_pattern`
    completely. Everything the model sees has been through
    inference-contract.md sections 1-4 and nothing else.

    A fixed `vocabulary` is how a pruned model is rebuilt rather than truncated.
    Keys outside it are dropped before weighting (contract section 5), so IDF is
    fitted for the kept keys only and the L2 norm runs over the kept keys only --
    which is what the browser will compute with the pruned `vocab.bin`. List
    position becomes feature index.
    """
    if vocabulary is not None and min_df != 1:
        # scikit-learn ignores min_df under a fixed vocabulary; refuse rather
        # than record a setting that did nothing.
        raise ValueError("min_df has no effect with a fixed vocabulary")
    return TfidfVectorizer(
        analyzer=analyzer,
        min_df=min_df,
        vocabulary=vocabulary,
        # Contract section 6: raw counts, smoothed IDF, L2.
        sublinear_tf=False,
        smooth_idf=True,
        norm="l2",
    )


def build_pipeline(
    *,
    features: str = FULL_FEATURES,
    min_df: int = 1,
    c_value: float = DEFAULT_C,
    meta_scale: float = DEFAULT_META_SCALE,
    vocabulary: list[str] | None = None,
) -> Pipeline:
    """The fitted model for one feature set.

    `word` reproduces the Milestone 3 baseline exactly — same steps, same step
    names, same analyzer — so that the number every later milestone is compared
    against can still be refitted rather than quoted from PROGRESS.md.

    `full` puts word and character features through **one** vectorizer, so they
    share one vocabulary and one L2 normalization across the whole text block
    (contract section 6.3). Two vectorizers behind the union would normalize each
    block to unit length separately and produce a model the browser cannot
    reproduce, with metrics that look perfectly healthy.

    The structural block is unioned on *after* that vectorizer, which is what
    keeps it outside the norm, and is scaled there. Union order fixes the index
    layout of contract section 8: text at `[0, T)`, structural at `[T, T+16)`.

    `vocabulary` fixes the text keys, for a model rebuilt on a pruned vocabulary.
    `None` lets the vectorizer learn every key it sees in training.
    """
    if features not in FEATURE_SETS:
        raise ValueError(f"features must be one of {FEATURE_SETS}, got {features!r}")

    if features == WORD_FEATURES:
        return Pipeline(
            [
                ("tfidf", build_text_vectorizer(word_analyzer, min_df, vocabulary)),
                ("clf", build_classifier(c_value)),
            ]
        )

    return Pipeline(
        [
            (
                "features",
                FeatureUnion(
                    [
                        ("text", build_text_vectorizer(full_analyzer, min_df, vocabulary)),
                        ("structural", StructuralFeatures(scale=meta_scale)),
                    ]
                ),
            ),
            ("clf", build_classifier(c_value)),
        ]
    )


def text_vectorizer(pipeline: Pipeline) -> TfidfVectorizer:
    """The TF-IDF step, whichever feature set the pipeline was built for."""
    if "tfidf" in pipeline.named_steps:
        return pipeline.named_steps["tfidf"]
    return pipeline.named_steps["features"].transformer_list[0][1]


def feature_counts(pipeline: Pipeline) -> dict[str, int]:
    """Text, meta and total counts — the shape of the manifest's `features` block."""
    text = len(text_vectorizer(pipeline).vocabulary_)
    meta = STRUCTURAL_COUNT if "features" in pipeline.named_steps else 0
    return {"text": text, "meta": meta, "total": text + meta}


def feature_space(*, features: str, meta_scale: float) -> dict[str, object]:
    """The manifest constants that describe the feature space, recorded at fit time.

    Milestone 6 writes these into `manifest.json`. They are recorded now because
    a model whose feature space is only described by the code that happened to be
    checked out when it was fitted cannot be audited later.
    """
    return {
        "featureSet": features,
        "wordNgrams": list(WORD_SIZES),
        "charNgrams": list(CHAR_SIZES) if features == FULL_FEATURES else [],
        "metaFeatureScale": meta_scale if features == FULL_FEATURES else 0.0,
    }


def labels_to_targets(rows: list[Row]) -> list[int]:
    """1 for scam, 0 for legitimate. The positive class is fixed by metrics.md."""
    return [1 if row.label == POSITIVE_LABEL else 0 for row in rows]


def corpus_digest(path: Path) -> str:
    """SHA-256 of the corpus file, so a model can be tied to exact training data."""
    return hashlib.sha256(path.read_bytes()).hexdigest()


def save(pipeline: Pipeline, metadata: TrainingMetadata, directory: Path) -> None:
    """Write the fitted pipeline and its metadata into `directory`."""
    directory.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipeline, directory / MODEL_FILE)
    (directory / METADATA_FILE).write_text(metadata.to_json() + "\n", encoding="utf-8", newline="")


def write_vocabulary(keys: list[str], source: dict[str, object], path: Path) -> None:
    """Write a fixed vocabulary, in index order, with where it came from.

    Readable JSON until Milestone 11 serializes `vocab.bin` (contract section 5).
    `source` records the model the keys were ranked from, so a pruned artifact can
    be traced back to the fit that chose its features.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    document = {"source": source, "keys": keys}
    text = json.dumps(document, indent=1, ensure_ascii=False) + "\n"
    path.write_text(text, encoding="utf-8", newline="")


def read_vocabulary(path: Path) -> tuple[list[str], dict[str, object]]:
    """Read back a vocabulary written by `write_vocabulary`: its keys and source."""
    document = json.loads(path.read_text(encoding="utf-8"))
    return document["keys"], document["source"]


def load(directory: Path) -> tuple[Pipeline, dict[str, object]]:
    """Read back a fitted pipeline and its metadata."""
    pipeline = joblib.load(directory / MODEL_FILE)
    metadata = json.loads((directory / METADATA_FILE).read_text(encoding="utf-8"))
    return pipeline, metadata


def _length_features(texts: list[str]) -> np.ndarray:
    """One feature per document: log1p of its raw character length."""
    return np.array([[math.log1p(len(text))] for text in texts], dtype=np.float64)


def build_length_control() -> Pipeline:
    """A Logistic Regression that sees message length and nothing else.

    This is a control, not a candidate. PROGRESS.md records that the corpus
    correlates medium with label -- scam sits at p50 718 characters against 107
    for legitimate -- so a word model can score well by learning "long" rather
    than "scam".

    Reporting the baseline without this number next to it would be reporting a
    result we cannot interpret. If the baseline does not clearly beat the
    control, the headline figure is measuring medium.
    """
    return Pipeline(
        [
            ("length", FunctionTransformer(_length_features)),
            ("clf", LogisticRegression(solver=SOLVER, max_iter=MAX_ITER)),
        ]
    )
