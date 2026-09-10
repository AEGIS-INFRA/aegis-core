"""The Milestone 3 baseline model: TF-IDF over word n-grams, Logistic Regression.

Deliberately boring. This is the reference every later milestone is measured
against, so it uses the plainest thing that fits the inference contract and no
size or latency work at all — that is Milestones 11 and 13.

The vectorizer settings are not free choices. Contract section 6 fixes raw-count
term frequency, scikit-learn's smoothed IDF, and L2 normalization, so that the
IDF values exported later match what training computed.
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass
from pathlib import Path

import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import FunctionTransformer

from training.src.dataset import POSITIVE_LABEL, Row
from training.src.features import word_analyzer

MODEL_FILE = "model.joblib"
METADATA_FILE = "metadata.json"

# Inverse regularization strength. 1.0 is scikit-learn's default and is left
# there on purpose: tuning it is a Milestone 4+ concern, and a baseline that has
# been quietly tuned is not a baseline.
DEFAULT_C = 1.0

# lbfgs over liblinear because liblinear's dual solver introduces run-to-run
# variation; the baseline has to be reproducible before it is anything else.
SOLVER = "lbfgs"
MAX_ITER = 1000


@dataclass(frozen=True, slots=True)
class TrainingMetadata:
    """What the model was fitted on, recorded so a metric can be traced to data."""

    corpus_sha256: str
    corpus_rows: int
    train_rows: int
    train_positives: int
    split_fingerprints: dict[str, str]
    vocabulary_size: int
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
                "params": self.params,
            },
            indent=2,
            sort_keys=True,
        )


def build_pipeline(*, min_df: int = 1, c_value: float = DEFAULT_C) -> Pipeline:
    """TF-IDF over contract word features, then Logistic Regression.

    `analyzer=word_analyzer` bypasses scikit-learn's own lowercasing and
    `token_pattern` completely. Everything the model sees has been through
    inference-contract.md sections 1-3 and nothing else.

    `class_weight` is left at None despite the corpus being 21.3% scam. Balancing
    would distort the predicted probabilities, and the headline metric is PR-AUC,
    which is threshold-free and does not need it. Calibration is Milestone 9's
    job and is fitted against the artifact that ships (D6).
    """
    return Pipeline(
        [
            (
                "tfidf",
                TfidfVectorizer(
                    analyzer=word_analyzer,
                    min_df=min_df,
                    # Contract section 6: raw counts, smoothed IDF, L2.
                    sublinear_tf=False,
                    smooth_idf=True,
                    norm="l2",
                ),
            ),
            (
                "clf",
                LogisticRegression(solver=SOLVER, max_iter=MAX_ITER, C=c_value),
            ),
        ]
    )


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
