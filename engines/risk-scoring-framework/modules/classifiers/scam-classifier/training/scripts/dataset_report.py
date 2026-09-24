"""Print corpus statistics.

    uv run python -m training.scripts.dataset_report

Exits non-zero if the corpus is unfit to train on, so the command is usable as
a gate and not only as something to read.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from training.src.dataset import DatasetError, read_jsonl, validate
from training.src.report import integrity_problems, render

DEFAULT_CORPUS = Path("training/data/corpus.jsonl")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--corpus",
        type=Path,
        default=DEFAULT_CORPUS,
        help=f"corpus JSONL file (default: {DEFAULT_CORPUS})",
    )
    args = parser.parse_args(argv)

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

    print(render(rows, path=str(args.corpus)))
    return 1 if integrity_problems(rows) else 0


if __name__ == "__main__":
    raise SystemExit(main())
