"""Rank text features by learned importance and choose a vocabulary — roadmap Milestone 5.

Importance is the magnitude of a feature's coefficient in a model fitted over the
whole feature space. Every text feature is L2-normalized into the same block
(contract section 6.3), so their coefficients are on one scale and can be ranked
against each other directly.

Only text features are ranked. The sixteen structural features are fixed by
contract section 7 and are not the pruning target: they are always kept, at
indices `[T, T+16)` after whatever text vocabulary is chosen.

A selection is a vocabulary, not a column mask. The model is rebuilt on it and
retrained (`build_pipeline(vocabulary=...)`), because cutting columns out of a
fitted matrix keeps IDF and L2 norms computed over features that no longer exist.
"""

from __future__ import annotations

from sklearn.pipeline import Pipeline

from training.src.model import text_vectorizer

# Placeholder sizes for the size axis of the comparison, until Milestones 6 and 11
# fix the real formats. One FP32 IDF value and one FP32 weight per feature, and
# the key as UTF-8 plus a one-byte separator. Milestone 9 may quantize the weights
# to INT8; this is the uncompressed FP32 estimate.
IDF_BYTES = 4
WEIGHT_BYTES = 4
SEPARATOR_BYTES = 1


def rank_text_features(pipeline: Pipeline) -> list[tuple[str, float]]:
    """Every text key with its coefficient, most important first.

    Ties in magnitude are broken by key, so a ranking -- and therefore every
    vocabulary cut from it -- is a function of the fitted model alone.
    """
    vocabulary = text_vectorizer(pipeline).vocabulary_
    coefficients = pipeline.named_steps["clf"].coef_[0]
    ranked = [(key, float(coefficients[index])) for key, index in vocabulary.items()]
    ranked.sort(key=lambda item: (-abs(item[1]), item[0]))
    return ranked


def select(ranking: list[tuple[str, float]], count: int) -> list[str]:
    """The top `count` keys, in vocabulary order.

    Vocabulary order is sorted key order, as the unpruned vectorizer assigns it,
    rather than rank order. Indices then do not move when two keys trade places
    in a refitted ranking, and `vocab.bin` reads as a sorted list.
    """
    if not 0 < count <= len(ranking):
        raise ValueError(f"count must be in (0, {len(ranking)}], got {count}")
    return sorted(key for key, _ in ranking[:count])


def estimated_asset_bytes(keys: list[str], meta_count: int) -> int:
    """Rough size of `vocab.bin` + `idf.f32` + the weights for this vocabulary.

    An estimate for comparing candidate counts with each other, not a number to
    hold against the 500 KiB budget: the ONNX graph and manifest are left out,
    and the real formats do not exist yet.
    """
    vocabulary = sum(len(key.encode("utf-8")) + SEPARATOR_BYTES for key in keys)
    idf = IDF_BYTES * len(keys)
    weights = WEIGHT_BYTES * (len(keys) + meta_count)
    return vocabulary + idf + weights
