"""Deterministic split assignment and duplicate collapse.

Splits come from a hash of the message content, not from a shuffle.

A seeded `train_test_split` is stable only while the input set is unchanged.
Add ten rows next milestone and it reassigns unrelated rows, so every metric
compared across that change is quietly measuring a different test set. The
roadmap requires splits that do not silently reshuffle between runs, and a seed
does not provide that.

Hashing the content gives three properties for free:

  - adding data never moves an existing row
  - identical messages land in the same split by construction, so a duplicate
    cannot straddle train and test and inflate the score
  - there is no seed to lose, and the result is reproducible from any machine
"""

from __future__ import annotations

import hashlib
from collections import defaultdict
from dataclasses import replace

from training.src.dataset import HARD_NEGATIVE, TEST, TRAIN, VALIDATION, Row

# Bucket ranges over 0-99. Contiguous rather than interleaved so the boundaries
# are obvious, and stated here rather than derived from percentages so that
# rounding can never move them.
BUCKET_COUNT = 100
SPLIT_BUCKETS: tuple[tuple[str, range], ...] = (
    (TRAIN, range(0, 80)),
    (VALIDATION, range(80, 90)),
    (TEST, range(90, 100)),
)


def dedup_key(text: str) -> str:
    """Canonical form used *only* for duplicate detection and split assignment.

    Deliberately **not** the inference contract's normalization (section 1).
    That pipeline is owned by docs/inference-contract.md, arrives in Milestone 3,
    and is versioned by `schemaVersion` — binding split assignment to it would
    make every future contract change reshuffle the entire corpus and invalidate
    the baseline. This is a local, frozen, intentionally dumb canonicalization:
    collapse whitespace, casefold. Changing it reshuffles the corpus, so don't.
    """
    return " ".join(text.split()).casefold()


def content_hash(text: str) -> str:
    """Stable hex digest of the dedup key. Stable across machines and runs."""
    return hashlib.sha256(dedup_key(text).encode("utf-8")).hexdigest()


def bucket(text: str) -> int:
    """Map text to a bucket in [0, BUCKET_COUNT)."""
    return int(content_hash(text)[:8], 16) % BUCKET_COUNT


def split_for_bucket(index: int) -> str:
    for name, span in SPLIT_BUCKETS:
        if index in span:
            return name
    raise ValueError(f"bucket {index} is outside {BUCKET_COUNT} buckets")


def assign_split(text: str, *, hard_negative: bool = False) -> str:
    """Pick the split for one message.

    Hard negatives bypass bucketing entirely. They are a dedicated evaluation
    set (metrics.md section 3), held out of train, validation and test rather
    than sampled from them.
    """
    return HARD_NEGATIVE if hard_negative else split_for_bucket(bucket(text))


def conflicting_labels(rows: list[Row]) -> dict[str, set[str]]:
    """Dedup keys carrying more than one label, mapped to those labels.

    Check this *before* collapsing. Two sources holding the same message under
    opposite labels is a data problem, and collapse_duplicates would otherwise
    resolve it by id order — quietly picking a winner and training on it.
    """
    labels_by_key: dict[str, set[str]] = defaultdict(set)
    for row in rows:
        labels_by_key[dedup_key(row.text)].add(row.label)
    return {key: labels for key, labels in labels_by_key.items() if len(labels) > 1}


def collapse_duplicates(rows: list[Row]) -> tuple[list[Row], int]:
    """Drop rows whose text repeats, keeping the lowest id of each group.

    Runs *before* split assignment. Duplicates would otherwise be counted twice
    in training and, if one copy landed in test, leak the answer.

    Keeping the lowest id rather than the first encountered makes the result
    independent of the order sources happen to be read in.
    """
    best: dict[str, Row] = {}
    for row in rows:
        key = dedup_key(row.text)
        current = best.get(key)
        if current is None or row.id < current.id:
            best[key] = row
    kept = sorted(best.values(), key=lambda row: row.id)
    return kept, len(rows) - len(kept)


def apply_splits(rows: list[Row], *, hard_negative_sources: frozenset[str]) -> list[Row]:
    """Return rows with `split` filled in.

    A source is either a hard-negative source or it is not; membership is not
    decided per row, so the dedicated evaluation set stays a property of where
    the data came from rather than of how any individual message looks.
    """
    return [
        replace(row, split=assign_split(row.text, hard_negative=row.source in hard_negative_sources))
        for row in rows
    ]


def leaked_keys(rows: list[Row]) -> dict[str, set[str]]:
    """Dedup keys appearing in more than one split, mapped to those splits.

    Should always be empty: collapse_duplicates removes repeats, and identical
    text hashes to one bucket. A non-empty result means the corpus was built by
    something that bypassed this module.
    """
    splits_by_key: dict[str, set[str]] = defaultdict(set)
    for row in rows:
        splits_by_key[dedup_key(row.text)].add(row.split)
    return {key: splits for key, splits in splits_by_key.items() if len(splits) > 1}


def split_fingerprint(rows: list[Row], split: str) -> str:
    """Short digest of one split's membership.

    Printed by the dataset report so an accidental reshuffle shows up as a
    changed number instead of passing unnoticed.
    """
    digests = sorted(content_hash(row.text) for row in rows if row.split == split)
    return hashlib.sha256("".join(digests).encode("ascii")).hexdigest()[:12]
