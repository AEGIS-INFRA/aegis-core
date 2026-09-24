"""UCI SMS Spam Collection.

One tab-separated record per line: `ham|spam <TAB> message`. 5,574 rows, 747
spam. Verified UTF-8 — decoded strictly so a corrupted download fails loudly
rather than silently producing mojibake features.

Almeida, Gomez Hidalgo and Yamakami, "Contributions to the study of SMS spam
filtering" (DOCENG'11). Free for research use.
"""

from __future__ import annotations

import zipfile
from pathlib import Path

from training.src.dataset import NEGATIVE_LABEL, POSITIVE_LABEL, Row

NAME = "sms_spam"
ARCHIVE = "sms_spam_collection.zip"
MEMBER = "SMSSpamCollection"
CATEGORY = "sms"

# Upstream's labels. `spam` here is unsolicited commercial and fraudulent SMS,
# which is what this project calls `scam`.
LABEL_MAP = {"spam": POSITIVE_LABEL, "ham": NEGATIVE_LABEL}


def load(raw_dir: Path) -> list[Row]:
    archive = raw_dir / ARCHIVE
    with zipfile.ZipFile(archive) as bundle:
        text = bundle.read(MEMBER).decode("utf-8")

    rows: list[Row] = []
    for number, line in enumerate(text.splitlines()):
        if not line.strip():
            continue
        label, _, message = line.partition("\t")
        if not message.strip():
            continue
        if label not in LABEL_MAP:
            raise ValueError(f"{ARCHIVE}:{MEMBER} line {number + 1}: unknown label {label!r}")
        rows.append(
            Row(
                id=f"{NAME}-{number:05d}",
                text=message,
                label=LABEL_MAP[label],
                source=NAME,
                category=CATEGORY,
                split="",
            )
        )
    return rows
