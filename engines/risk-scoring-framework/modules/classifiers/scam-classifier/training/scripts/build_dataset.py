"""Build the frozen corpus from the downloaded sources.

    uv run python -m training.scripts.download_sources
    uv run python -m training.scripts.build_dataset

Offline and deterministic: the same raw archives always produce a byte-identical
corpus.jsonl, so a changed file means the inputs or the rules changed, never the
run.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from training.src.dataset import DatasetError, validate, write_jsonl
from training.src.sources import ARCHIVES, HARD_NEGATIVE_SOURCES, load_all
from training.src.splits import apply_splits, collapse_duplicates, conflicting_labels

DEFAULT_RAW = Path("training/data/raw")
DEFAULT_CORPUS = Path("training/data/corpus.jsonl")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW)
    parser.add_argument("--out", type=Path, default=DEFAULT_CORPUS)
    args = parser.parse_args(argv)

    missing = [a.filename for a in ARCHIVES if not (args.raw_dir / a.filename).exists()]
    if missing:
        print(f"Missing raw archive(s) in {args.raw_dir}: {', '.join(missing)}", file=sys.stderr)
        print("Fetch them with:\n  uv run python -m training.scripts.download_sources", file=sys.stderr)
        return 2

    rows = load_all(args.raw_dir)
    print(f"loaded      {len(rows)} rows from {len(ARCHIVES)} archives")

    # Before collapsing, not after: collapse_duplicates resolves duplicates by id
    # order, so a message held under opposite labels by two sources would be
    # silently decided rather than reported.
    conflicts = conflicting_labels(rows)
    if conflicts:
        print(f"{len(conflicts)} text(s) carry more than one label:", file=sys.stderr)
        for key, labels in list(conflicts.items())[:5]:
            print(f"  {sorted(labels)}  {key[:90]}", file=sys.stderr)
        return 1

    rows, dropped = collapse_duplicates(rows)
    print(f"collapsed   {dropped} duplicate(s), {len(rows)} remain")

    rows = apply_splits(rows, hard_negative_sources=HARD_NEGATIVE_SOURCES)

    try:
        validate(rows)
    except DatasetError as error:
        print(f"Built corpus is invalid:\n{error}", file=sys.stderr)
        return 1

    written = write_jsonl(args.out, rows)
    print(f"wrote       {written} rows to {args.out} ({args.out.stat().st_size} bytes)")
    print("\nNext:\n  uv run python -m training.scripts.dataset_report")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
