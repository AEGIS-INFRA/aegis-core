"""Download the public corpora into training/data/raw/.

    uv run python -m training.scripts.download_sources

Kept separate from the build so that building a corpus never touches the
network: the same raw files must produce the same corpus, offline, forever.
Raw archives are gitignored — they are large, and redistributing them is not
this repository's job.
"""

from __future__ import annotations

import argparse
import hashlib
import sys
import urllib.request
from pathlib import Path

from training.src.sources import ARCHIVES

DEFAULT_RAW = Path("training/data/raw")
CHUNK = 1 << 16


def digest(path: Path) -> str:
    sha = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(CHUNK):
            sha.update(chunk)
    return sha.hexdigest()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--raw-dir", type=Path, default=DEFAULT_RAW)
    parser.add_argument("--force", action="store_true", help="re-download files already present")
    args = parser.parse_args(argv)

    args.raw_dir.mkdir(parents=True, exist_ok=True)
    failures = 0

    for archive in ARCHIVES:
        target = args.raw_dir / archive.filename

        if target.exists() and not args.force:
            if digest(target) == archive.sha256:
                print(f"ok       {archive.filename}  (already present)")
                continue
            print(f"stale    {archive.filename}  digest mismatch, re-downloading")

        print(f"fetching {archive.filename}  <- {archive.url}")
        try:
            urllib.request.urlretrieve(archive.url, target)  # noqa: S310 - URLs are pinned above
        except OSError as error:
            print(f"FAILED   {archive.filename}: {error}", file=sys.stderr)
            failures += 1
            continue

        found = digest(target)
        if found != archive.sha256:
            print(f"FAILED   {archive.filename}: sha256 {found}, expected {archive.sha256}", file=sys.stderr)
            failures += 1
            continue
        print(f"ok       {archive.filename}  {target.stat().st_size} bytes  — {archive.note}")

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
