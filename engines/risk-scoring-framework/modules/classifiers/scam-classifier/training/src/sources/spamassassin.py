"""SpamAssassin public corpus — raw RFC822 mail.

Three sets are used. `hard_ham` is upstream's own selection of legitimate mail
that closely resembles spam, which makes it a real hard-negative evaluation set
rather than one we invented.

Only what a person would actually read is kept: the Subject line and the body.
Headers are routing metadata, and a classifier trained on them would learn the
2002 mail infrastructure instead of the message.

Apache SpamAssassin public corpus, freely redistributable.
"""

from __future__ import annotations

import re
import tarfile
from dataclasses import dataclass
from email import policy
from email.parser import BytesParser
from html.parser import HTMLParser
from pathlib import Path

from training.src.dataset import NEGATIVE_LABEL, POSITIVE_LABEL, Row

CATEGORY = "email"

# Long emails would dominate TF-IDF and distort the length distribution against
# 160-character SMS. 4,000 characters keeps a realistic message intact while
# stopping one newsletter counting as much as forty texts.
MAX_CHARS = 4000


@dataclass(frozen=True, slots=True)
class Spec:
    name: str
    archive: str
    label: str


SPAM = Spec("spamassassin_spam", "20030228_spam_2.tar.bz2", POSITIVE_LABEL)
EASY_HAM = Spec("spamassassin_easy_ham", "20030228_easy_ham.tar.bz2", NEGATIVE_LABEL)
HARD_HAM = Spec("spamassassin_hard_ham", "20030228_hard_ham.tar.bz2", NEGATIVE_LABEL)

_WHITESPACE = re.compile(r"[ \t\r\f\v]+")
_BLANK_LINES = re.compile(r"\n{3,}")


class _TextFromHTML(HTMLParser):
    """Visible text only. Script and style content is not readable output."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._muted = 0

    def handle_starttag(self, tag: str, attrs: object) -> None:
        if tag in ("script", "style"):
            self._muted += 1

    def handle_endtag(self, tag: str) -> None:
        if tag in ("script", "style") and self._muted:
            self._muted -= 1
        elif tag in ("p", "br", "div", "tr", "li"):
            self.parts.append("\n")

    def handle_data(self, data: str) -> None:
        if not self._muted:
            self.parts.append(data)

    def text(self) -> str:
        return "".join(self.parts)


def _strip_html(markup: str) -> str:
    parser = _TextFromHTML()
    try:
        parser.feed(markup)
        parser.close()
    except Exception:
        # 2002-era mail contains genuinely broken markup. A partial parse is
        # better than dropping the message.
        pass
    return parser.text()


def _decode(part: object) -> str:
    """Bytes to text, tolerating the wrong or missing charsets these mails declare."""
    payload = part.get_payload(decode=True)
    if not payload:
        return ""
    charset = part.get_content_charset() or "latin-1"
    try:
        return payload.decode(charset, errors="replace")
    except LookupError:
        return payload.decode("latin-1", errors="replace")


def _body(message: object) -> str:
    """Prefer text/plain; fall back to stripped text/html."""
    plain: list[str] = []
    html: list[str] = []

    for part in message.walk() if message.is_multipart() else [message]:
        if part.get_content_maintype() == "multipart":
            continue
        if part.get_filename():
            continue  # an attachment is not readable message text
        content_type = part.get_content_type()
        if content_type == "text/plain":
            plain.append(_decode(part))
        elif content_type == "text/html":
            html.append(_strip_html(_decode(part)))

    return "\n".join(plain) if any(p.strip() for p in plain) else "\n".join(html)


def _tidy(text: str) -> str:
    """Collapse runs of spaces and blank lines, keeping newlines — a structural feature."""
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _WHITESPACE.sub(" ", text)
    text = "\n".join(line.strip() for line in text.split("\n"))
    return _BLANK_LINES.sub("\n\n", text).strip()


def load(raw_dir: Path, spec: Spec) -> list[Row]:
    rows: list[Row] = []
    parser = BytesParser(policy=policy.compat32)

    with tarfile.open(raw_dir / spec.archive) as bundle:
        members = sorted((m for m in bundle.getmembers() if m.isfile()), key=lambda m: m.name)
        for number, member in enumerate(members):
            handle = bundle.extractfile(member)
            if handle is None:
                continue
            message = parser.parsebytes(handle.read())

            subject = str(message.get("Subject", "") or "")
            text = _tidy(f"{subject}\n\n{_body(message)}")[:MAX_CHARS]
            if not text.strip():
                continue  # nothing readable survived; an attachment-only mail

            rows.append(
                Row(
                    id=f"{spec.name}-{number:05d}",
                    text=text,
                    label=spec.label,
                    source=spec.name,
                    category=CATEGORY,
                    split="",
                )
            )
    return rows
