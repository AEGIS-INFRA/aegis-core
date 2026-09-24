"""Text normalization — the canonical implementation of inference-contract.md section 1.

This module is the **single source of truth** for the placeholder regexes. The
contract deliberately does not write them out in prose: it says they are defined
once, in Python, and transliterated to TypeScript against a proving fixture
(Milestone 7). Two competing definitions in two languages is exactly the failure
this avoids, so edit them here and nowhere else.

The order below is fixed by the contract and is not an implementation detail.
URLs are consumed before emails so a URL's host is not mistaken for a domain,
and every specific rule runs before the generic number rule.

Changing anything in this file changes the feature space, which requires a
`schemaVersion` bump (CLAUDE.md, "must not accidentally change").
"""

from __future__ import annotations

import re
import unicodedata

# Currency symbols, after NFKC has folded the fullwidth forms onto these.
CURRENCY_SYMBOLS = "$\u20ac\u00a3\u00a5\u20b9\u20a6\u20a9"

# ISO codes spelled out rather than matched as any three letters, which would
# swallow "500 for" and similar.
CURRENCY_CODES = "usd|eur|gbp|jpy|inr|cad|aud|chf|cny|nzd"

# A decimal amount with optional thousands separators: 1  1,000  99.95  1,234.50
_AMOUNT = r"\d[\d,]*(?:\.\d+)?"

# Separators never include `\s`, so a match cannot run across a line break and
# swallow two unrelated numbers as one phone number. Up to two of them, so the
# common "+1 (555) 123-4567" shape survives: the run between "1" and "5" is a
# space and a parenthesis, and a single-character class would split the match.
_PHONE_SEPARATOR = r"[ .\-()]{0,2}"

# Ordered exactly as inference-contract.md section 1.3 requires.
PLACEHOLDER_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    # Scheme-qualified or www.-prefixed. Runs to the next whitespace; trailing
    # punctuation is kept inside the match, which is harmless because the whole
    # span collapses to one token anyway.
    ("__url__", re.compile(r"(?:[a-z][a-z0-9+.\-]*://|www\.)\S+")),
    ("__email__", re.compile(r"[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}")),
    # Seven or more digits total: one digit, then six or more separator-and-digit
    # pairs. Commas are not separators here, so "$1,000,000" is left for the
    # money rule rather than eaten as a phone number.
    ("__phone__", re.compile(r"\+?\d(?:" + _PHONE_SEPARATOR + r"\d){6,}")),
    (
        "__money__",
        re.compile(
            # Raw f-strings: a plain f-string turns the \b word boundary into a
            # backspace character and silently kills the whole alternative.
            rf"[{re.escape(CURRENCY_SYMBOLS)}] ?{_AMOUNT}\b"
            rf"|{_AMOUNT} ?(?:{CURRENCY_CODES})\b"
            rf"|(?:{CURRENCY_CODES}) ?{_AMOUNT}\b"
        ),
    ),
    # Single digits survive as literal characters, by design: "1" in "account 1"
    # carries no signal worth a placeholder, and collapsing it would destroy
    # character n-grams that do.
    ("__num__", re.compile(r"\d{2,}")),
)

PLACEHOLDER_TOKENS = frozenset(token for token, _ in PLACEHOLDER_RULES)


def substitute_placeholders(text: str) -> str:
    """Apply the placeholder rules in contract order to an already-lowercased string.

    Each match becomes the placeholder surrounded by single spaces, so it cannot
    fuse with an adjacent word. The surrounding spaces are tidied by the
    whitespace collapse in `normalize`.

    Placeholders contain no digits, so a rule cannot match the output of an
    earlier one.
    """
    for token, pattern in PLACEHOLDER_RULES:
        text = pattern.sub(f" {token} ", text)
    return text


def collapse_whitespace(text: str) -> str:
    r"""Collapse runs of Unicode whitespace to one U+0020 and trim both ends.

    The surviving single space is significant: it stays inside `normText` and so
    participates in character n-grams, which is how the model learns word
    boundaries without explicit sentinels (contract section 1.4).

    Parity hazard for Milestone 7: `str.split()` splits on a slightly wider set
    than JavaScript's `\s`, including the C0 file/group separators U+001C-U+001F.
    The fixtures must cover them.
    """
    return " ".join(text.split())


def normalize(text: str) -> str:
    """Produce `normText` — the sole input to n-gram extraction.

    NFKC, then lowercase, then placeholders, then whitespace. The order is fixed
    by the contract: NFKC first so evasion forms like fullwidth Latin and
    mathematical alphanumerics fold onto ASCII before anything tries to match
    them, and whitespace last so placeholder padding is cleaned up.
    """
    text = unicodedata.normalize("NFKC", text)
    text = text.lower()
    text = substitute_placeholders(text)
    return collapse_whitespace(text)
