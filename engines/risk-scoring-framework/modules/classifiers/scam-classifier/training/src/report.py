"""Corpus statistics, rendered as plain text.

This is Milestone 2's acceptance check: the numbers a person needs before
trusting the corpus enough to train on it. No pandas — the corpus is a list of
small records and the standard library covers it.

The integrity section is the part that matters. Everything above it is context;
those three counts must all be zero or the corpus is not fit to train on.
"""

from __future__ import annotations

from collections import Counter, defaultdict

from training.src.dataset import LABELS, POSITIVE_LABEL, SPLITS, Row
from training.src.splits import (
    collapse_duplicates,
    conflicting_labels,
    leaked_keys,
    split_fingerprint,
)

PERCENTILES = (50, 90, 99)


def _percentile(values: list[int], point: int) -> int:
    """Nearest-rank percentile. Values must be sorted."""
    if not values:
        return 0
    index = max(0, min(len(values) - 1, round(point / 100 * len(values)) - 1))
    return values[index]


def render_table(headers: tuple[str, ...], rows: list[tuple[str, ...]]) -> str:
    """Left-align the first column, right-align the rest."""
    if not rows:
        return "  (none)"
    widths = [max(len(str(cell)) for cell in (headers[i], *(row[i] for row in rows))) for i in range(len(headers))]

    def line(cells: tuple[str, ...]) -> str:
        parts = [str(cells[0]).ljust(widths[0])]
        parts += [str(cells[i]).rjust(widths[i]) for i in range(1, len(cells))]
        return "  " + "  ".join(parts)

    return "\n".join([line(headers), "  " + "  ".join("-" * width for width in widths), *(line(row) for row in rows)])


def _share(part: int, whole: int) -> str:
    return f"{100 * part / whole:.1f}%" if whole else "-"


def _split_section(rows: list[Row]) -> str:
    counts = Counter(row.split for row in rows)
    table: list[tuple[str, ...]] = []
    for split in SPLITS:
        total = counts.get(split, 0)
        scams = sum(1 for row in rows if row.split == split and row.label == POSITIVE_LABEL)
        table.append(
            (
                split,
                str(total),
                _share(total, len(rows)),
                str(scams),
                _share(scams, total),
                split_fingerprint(rows, split),
            )
        )
    return render_table(("split", "rows", "share", "scam", "scam %", "fingerprint"), table)


def _label_section(rows: list[Row]) -> str:
    counts = Counter(row.label for row in rows)
    table = [(label, str(counts.get(label, 0)), _share(counts.get(label, 0), len(rows))) for label in sorted(LABELS)]
    return render_table(("label", "rows", "share"), table)


def _source_section(rows: list[Row]) -> str:
    by_source: dict[str, list[Row]] = defaultdict(list)
    for row in rows:
        by_source[row.source].append(row)
    table = []
    for source in sorted(by_source):
        group = by_source[source]
        labels = sorted({row.label for row in group})
        splits = sorted({row.split for row in group}, key=SPLITS.index)
        table.append((source, str(len(group)), ",".join(labels), ",".join(splits)))
    return render_table(("source", "rows", "labels", "splits"), table)


def _category_section(rows: list[Row]) -> str:
    """Category breakdown, hard negatives first — they are what the <3% FPR target measures."""
    hard = [row for row in rows if row.split == "hard_negative"]
    counts = Counter(row.category for row in hard)
    table = [(category, str(count), _share(count, len(hard))) for category, count in counts.most_common()]
    return render_table(("hard-negative category", "rows", "share"), table)


def _length_section(rows: list[Row]) -> str:
    """Character length by label.

    Worth reading before training: if scam and legitimate texts separate cleanly
    on length alone, a classifier can score well without learning anything about
    scams, and the Milestone 3 baseline would be flattering nonsense.
    """
    table = []
    for label in sorted(LABELS):
        lengths = sorted(len(row.text) for row in rows if row.label == label)
        if not lengths:
            continue
        table.append(
            (
                label,
                str(len(lengths)),
                str(lengths[0]),
                *(str(_percentile(lengths, point)) for point in PERCENTILES),
                str(lengths[-1]),
            )
        )
    headers = ("label", "rows", "min", *(f"p{point}" for point in PERCENTILES), "max")
    return render_table(headers, table)


def integrity_problems(rows: list[Row]) -> list[str]:
    """Conditions that make the corpus unfit to train on. Empty means healthy."""
    problems = []

    _, duplicates = collapse_duplicates(rows)
    if duplicates:
        problems.append(f"{duplicates} duplicate row(s) — the corpus was not built through collapse_duplicates")

    conflicts = conflicting_labels(rows)
    if conflicts:
        problems.append(f"{len(conflicts)} text(s) carry more than one label")

    leaks = leaked_keys(rows)
    if leaks:
        problems.append(f"{len(leaks)} text(s) appear in more than one split — train/test leakage")

    return problems


def render(rows: list[Row], *, path: str) -> str:
    """Full report. Returns the text; the caller prints it."""
    problems = integrity_problems(rows)
    sections = [
        f"Corpus report — {path}",
        f"{len(rows)} rows, {len({row.source for row in rows})} sources, {len({row.category for row in rows})} categories",
        "",
        "Splits",
        _split_section(rows),
        "",
        "Labels",
        _label_section(rows),
        "",
        "Sources",
        _source_section(rows),
        "",
        "Hard negatives",
        _category_section(rows),
        "",
        "Text length (characters)",
        _length_section(rows),
        "",
        "Integrity",
        "  OK — no duplicates, no label conflicts, no split leakage"
        if not problems
        else "\n".join(f"  FAIL: {problem}" for problem in problems),
    ]
    return "\n".join(sections)
