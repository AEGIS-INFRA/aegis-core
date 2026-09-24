"""Corpus schema, JSONL I/O, and validation.

The corpus is one JSONL file: a record per line, UTF-8, LF-terminated.

JSONL rather than CSV because structural features are computed on the *raw*
string (inference-contract.md, section 7) — uppercase ratio, newline count and
non-ASCII ratio must survive storage byte for byte. CSV quoting round-trips
embedded newlines in theory and corrupts them in practice; JSONL has one
unambiguous escape rule and stays greppable.
"""

from __future__ import annotations

import json
import re
from dataclasses import asdict, dataclass
from pathlib import Path

# Frozen field order. Written in this order on every line so the corpus diffs
# cleanly and two builds of the same data are byte-identical.
FIELD_ORDER = ("id", "text", "label", "source", "category", "split")

# The positive class is `scam` (metrics.md, section 2).
POSITIVE_LABEL = "scam"
NEGATIVE_LABEL = "legitimate"
LABELS = frozenset({POSITIVE_LABEL, NEGATIVE_LABEL})

# `hard_negative` is a fourth split, not a subset of test: metrics.md section 3
# requires hard-negative FPR to be measured on a set kept out of the test split,
# because general FPR is dominated by easy negatives and stays low even when the
# classifier is making the mistake users actually notice.
TRAIN, VALIDATION, TEST, HARD_NEGATIVE = "train", "validation", "test", "hard_negative"
SPLITS = (TRAIN, VALIDATION, TEST, HARD_NEGATIVE)

# Identifiers are ASCII and boring so they survive filenames, CLI args and JSON
# without escaping.
ID_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
TOKEN_PATTERN = re.compile(r"^[a-z0-9][a-z0-9_]*$")

# Validation reports at most this many problems before giving up. A malformed
# build tends to fail identically on every row; the first few are enough.
MAX_REPORTED_ERRORS = 20


class DatasetError(ValueError):
    """Raised when a corpus violates the schema."""


@dataclass(frozen=True, slots=True)
class Row:
    """One labelled message.

    `text` is stored exactly as ingested. Nothing in this module alters it.
    """

    id: str
    text: str
    label: str
    source: str
    category: str
    split: str


def row_from_obj(obj: object) -> Row:
    """Build a Row from a decoded JSON object, rejecting unknown fields."""
    if not isinstance(obj, dict):
        raise DatasetError(f"expected a JSON object, got {type(obj).__name__}")

    missing = [field for field in FIELD_ORDER if field not in obj]
    if missing:
        raise DatasetError(f"missing field(s): {', '.join(missing)}")

    unknown = [key for key in obj if key not in FIELD_ORDER]
    if unknown:
        raise DatasetError(f"unknown field(s): {', '.join(sorted(unknown))}")

    values = {field: obj[field] for field in FIELD_ORDER}
    for field, value in values.items():
        if not isinstance(value, str):
            raise DatasetError(f"{field} must be a string, got {type(value).__name__}")

    return Row(**values)


def to_json_line(row: Row) -> str:
    """Serialise one row with fields in FIELD_ORDER and no incidental whitespace."""
    ordered = {field: getattr(row, field) for field in FIELD_ORDER}
    return json.dumps(ordered, ensure_ascii=False, separators=(",", ":"))


def read_jsonl(path: Path) -> list[Row]:
    """Read a corpus file. Blank lines are skipped; anything else must parse."""
    rows: list[Row] = []
    with path.open(encoding="utf-8") as handle:
        for number, line in enumerate(handle, start=1):
            if not line.strip():
                continue
            try:
                rows.append(row_from_obj(json.loads(line)))
            except (json.JSONDecodeError, DatasetError) as error:
                raise DatasetError(f"{path.name} line {number}: {error}") from error
    return rows


def write_jsonl(path: Path, rows: list[Row]) -> int:
    """Write a corpus file sorted by id, and return the row count.

    Sorting makes the output independent of ingestion order, so rebuilding from
    the same sources produces a byte-identical file. `newline=""` stops Windows
    translating \\n into \\r\\n, which would make the same build differ by platform.
    """
    ordered = sorted(rows, key=lambda row: row.id)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="") as handle:
        for row in ordered:
            handle.write(to_json_line(row) + "\n")
    return len(ordered)


def validate(rows: list[Row]) -> None:
    """Raise DatasetError describing every schema violation found.

    Collects problems rather than failing on the first, so one build surfaces
    the whole mess instead of one row at a time.
    """
    problems: list[str] = []
    seen_ids: set[str] = set()

    for row in rows:
        where = f"id={row.id!r}" if row.id else "row with empty id"

        if not ID_PATTERN.match(row.id):
            problems.append(f"{where}: id must match {ID_PATTERN.pattern}")
        elif row.id in seen_ids:
            problems.append(f"{where}: duplicate id")
        else:
            seen_ids.add(row.id)

        if not row.text.strip():
            problems.append(f"{where}: text is empty or whitespace only")

        if row.label not in LABELS:
            problems.append(f"{where}: label {row.label!r} not in {sorted(LABELS)}")

        if not TOKEN_PATTERN.match(row.source):
            problems.append(f"{where}: source must match {TOKEN_PATTERN.pattern}")

        if not TOKEN_PATTERN.match(row.category):
            problems.append(f"{where}: category must match {TOKEN_PATTERN.pattern}")

        if row.split not in SPLITS:
            problems.append(f"{where}: split {row.split!r} not in {list(SPLITS)}")

    if problems:
        shown = problems[:MAX_REPORTED_ERRORS]
        suffix = "" if len(problems) == len(shown) else f"\n... and {len(problems) - len(shown)} more"
        raise DatasetError(f"{len(problems)} schema problem(s):\n  " + "\n  ".join(shown) + suffix)


def as_dicts(rows: list[Row]) -> list[dict[str, str]]:
    """Plain dicts, for pandas or ad-hoc inspection."""
    return [asdict(row) for row in rows]
