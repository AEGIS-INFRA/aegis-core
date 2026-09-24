"""Public corpora, and the mapping from each into the schema.

Every source is a public research corpus, downloaded to training/data/raw/ by
`training.scripts.download_sources` and never committed. Each archive is pinned
by SHA-256: these corpora are old and stable, so a changed digest means the
download is wrong, not that upstream moved on.

`category` currently records the medium (`sms` or `email`) rather than a harm
taxonomy. No taxonomy exists yet — Milestone 12 builds one while working
through hard-negative failures — and inventing one here would freeze guesses
into the corpus.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

from training.src.dataset import Row
from training.src.sources import sms_spam, spamassassin


@dataclass(frozen=True, slots=True)
class Archive:
    """One downloadable file."""

    filename: str
    url: str
    sha256: str
    note: str


ARCHIVES: tuple[Archive, ...] = (
    Archive(
        sms_spam.ARCHIVE,
        "https://archive.ics.uci.edu/static/public/228/sms+spam+collection.zip",
        "1587ea43e58e82b14ff1f5425c88e17f8496bfcdb67a583dbff9eefaf9963ce3",
        "UCI SMS Spam Collection — 5,574 SMS, 747 spam",
    ),
    Archive(
        spamassassin.SPAM.archive,
        "https://spamassassin.apache.org/old/publiccorpus/20030228_spam_2.tar.bz2",
        "40bc444c596ff3e71505ae334f115b16f9b946786ee68f09b921b6b99217fd00",
        "SpamAssassin public corpus — spam",
    ),
    Archive(
        spamassassin.EASY_HAM.archive,
        "https://spamassassin.apache.org/old/publiccorpus/20030228_easy_ham.tar.bz2",
        "2b7b65904bcfcc31d2b5f51946f2d261370b257402cbbd62930b46ab83367438",
        "SpamAssassin public corpus — ordinary legitimate mail",
    ),
    Archive(
        spamassassin.HARD_HAM.archive,
        "https://spamassassin.apache.org/old/publiccorpus/20030228_hard_ham.tar.bz2",
        "ce2ce67880643dbde65ea7f85bffbfe4417349c4bd80b6b0de56262ae6b0a9c9",
        "SpamAssassin public corpus — legitimate mail that resembles spam",
    ),
)

# Sources whose rows form the dedicated hard-negative evaluation set. hard_ham is
# upstream's own selection of legitimate mail that looks like spam, which is what
# metrics.md section 3 asks for — real messages rather than ones we invented.
HARD_NEGATIVE_SOURCES = frozenset({spamassassin.HARD_HAM.name})


def load_all(raw_dir: Path) -> list[Row]:
    """Load every source. Rows come back with `split` empty."""
    rows: list[Row] = []
    rows += sms_spam.load(raw_dir)
    for spec in (spamassassin.SPAM, spamassassin.EASY_HAM, spamassassin.HARD_HAM):
        rows += spamassassin.load(raw_dir, spec)
    return rows
