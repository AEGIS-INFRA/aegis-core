"""The sixteen structural features — inference-contract.md section 7.

These are not text features. They are computed on the **raw input string**, before
any normalization, because they measure the shape of a message rather than its
vocabulary: how long it is, how much of it is digits, whether it SHOUTS. Passing
them normText would destroy every one of those signals, since section 1 lowercases
the text and collapses URLs and amounts to placeholders.

They also live outside the L2 boundary. Contract section 6.3 normalizes the text
block only; these sixteen values are appended afterwards and scaled by the single
`metaFeatureScale` knob at assembly time, which is not this module's job.

`STRUCTURAL_NAMES` is the single source of the order. Adding, removing or
reordering a feature is a `schemaVersion` change (CLAUDE.md, "must not
accidentally change"), and the names are what the Milestone 4 inspection command
prints and what Milestone 7 diffs against.
"""

from __future__ import annotations

import math
import re
import unicodedata

from training.src.normalize import PLACEHOLDER_RULES

# Order is the contract's, and is load-bearing: these are feature indices
# [T, T+16) of the assembled vector.
STRUCTURAL_NAMES: tuple[str, ...] = (
    "charLength",
    "wordCount",
    "urlCount",
    "emailCount",
    "digitRatio",
    "uppercaseRatio",
    "punctuationRatio",
    "exclamationCount",
    "questionCount",
    "currencySymbolCount",
    "newlineCount",
    "avgTokenLength",
    "maxTokenLength",
    "domainLikeTokenCount",
    "phoneLikeTokenCount",
    "nonAsciiRatio",
)

STRUCTURAL_COUNT = len(STRUCTURAL_NAMES)

_RULES = dict(PLACEHOLDER_RULES)


def _ignore_case(pattern: re.Pattern[str]) -> re.Pattern[str]:
    """Recompile a section 1.3 pattern to also match uppercase input.

    The placeholder patterns use `[a-z]` character classes because section 1.3
    runs *after* the lowercasing of section 1.2 — they never see a capital.
    Features 2 and 3 count the same patterns on the raw string, where
    `HTTP://EXAMPLE.COM` is ordinary, so the patterns are reused with
    `IGNORECASE` rather than duplicated. Duplicating them would give the project
    a second definition of what a URL is, which is exactly what section 1.3
    exists to prevent.
    """
    return re.compile(pattern.pattern, pattern.flags | re.IGNORECASE)


URL_RE = _ignore_case(_RULES["__url__"])
EMAIL_RE = _ignore_case(_RULES["__email__"])

# Feature 13. Anchored with fullmatch, so it describes the whole token: one or
# more dot-separated labels ending in an alphabetic TLD of two or more characters.
DOMAIN_LIKE_RE = re.compile(r"[\w\-]+(?:\.[\w\-]+)*\.[a-z]{2,}", re.IGNORECASE)

# Stripped from both ends of a token before the domain test, so that a sentence
# final "example.com." and a parenthesised "(example.com)" still read as domains.
TOKEN_EDGE_PUNCTUATION = ".,;:!?\"'()[]{}<>"

# Feature 14. Removed before counting digits, per the contract's wording.
PHONE_STRIP = str.maketrans("", "", "+-() ")
PHONE_DIGIT_THRESHOLD = 7

# Feature 9. The Sc category is a superset of the six symbols the contract names
# and of the seven in normalize.CURRENCY_SYMBOLS; the contract asks for the
# category, so the category is what this counts.
CURRENCY_CATEGORY = "Sc"

# Feature 4. Nd rather than str.isdigit(), which is also true of superscripts and
# other No code points. Nd transliterates to \p{Nd} in TypeScript; isdigit() has
# no JavaScript equivalent at all.
DIGIT_CATEGORY = "Nd"

# Feature 5. Uppercase is Lu; the denominator is every cased letter, which
# includes titlecase Lt so that a digraph is not silently uncounted.
UPPERCASE_CATEGORY = "Lu"
CASED_CATEGORIES = frozenset({"Lu", "Ll", "Lt"})

# Feature 6. P* only. A dollar sign is Sc and is counted by feature 9, not here.
PUNCTUATION_CATEGORY_PREFIX = "P"


def _ratio(numerator: int, denominator: int) -> float:
    """0.0 rather than a crash when the denominator is zero (contract section 7)."""
    return numerator / denominator if denominator else 0.0


def _is_domain_like(token: str) -> bool:
    return DOMAIN_LIKE_RE.fullmatch(token.strip(TOKEN_EDGE_PUNCTUATION)) is not None


def _is_phone_like(token: str) -> bool:
    stripped = token.translate(PHONE_STRIP)
    digits = sum(1 for char in stripped if unicodedata.category(char) == DIGIT_CATEGORY)
    return digits >= PHONE_DIGIT_THRESHOLD


def structural_features(text: str) -> list[float]:
    """The sixteen features of contract section 7, in order, transformed.

    Counts are log1p-transformed: unbounded counts are bounded without a
    hand-tuned cap, and log1p(0) = 0 keeps an absent signal at exactly zero.
    Ratios are already in [0, 1] and are returned untransformed.

    `metaFeatureScale` is **not** applied here. It is a manifest constant applied
    to the whole block at vector assembly, and folding it in at this level would
    give the project two places that scale structural features.

    Empty input yields sixteen zeros, not an error.
    """
    # One pass for everything that is a per-code-point tally. len(text) counts
    # code points in Python 3; the TypeScript side must use
    # Array.from(text).length, not text.length, which counts UTF-16 units.
    char_length = len(text)
    digits = 0
    uppercase = 0
    cased = 0
    punctuation = 0
    currency = 0
    non_ascii = 0
    for char in text:
        category = unicodedata.category(char)
        if category == DIGIT_CATEGORY:
            digits += 1
        if category == UPPERCASE_CATEGORY:
            uppercase += 1
        if category in CASED_CATEGORIES:
            cased += 1
        if category.startswith(PUNCTUATION_CATEGORY_PREFIX):
            punctuation += 1
        if category == CURRENCY_CATEGORY:
            currency += 1
        if ord(char) > 0x7F:
            non_ascii += 1

    # Deliberately cruder than section 2 tokenization: whitespace runs measure
    # message shape, not vocabulary, and it is this split that makes a
    # 40-character URL read as one very long token.
    #
    # Parity hazard for Milestone 7: str.split() splits on a wider set than
    # JavaScript's \s, including the C0 separators U+001C-U+001F. The same hazard
    # is noted in normalize.collapse_whitespace; one fixture covers both.
    tokens = text.split()
    token_lengths = [len(token) for token in tokens]

    return [
        math.log1p(char_length),
        math.log1p(len(tokens)),
        math.log1p(len(URL_RE.findall(text))),
        math.log1p(len(EMAIL_RE.findall(text))),
        _ratio(digits, char_length),
        _ratio(uppercase, cased),
        _ratio(punctuation, char_length),
        math.log1p(text.count("!")),
        math.log1p(text.count("?")),
        math.log1p(currency),
        math.log1p(text.count("\n")),
        math.log1p(_ratio(sum(token_lengths), len(token_lengths))),
        math.log1p(max(token_lengths, default=0)),
        math.log1p(sum(1 for token in tokens if _is_domain_like(token))),
        math.log1p(sum(1 for token in tokens if _is_phone_like(token))),
        _ratio(non_ascii, char_length),
    ]


def describe(text: str) -> dict[str, float]:
    """Named feature values, for the Milestone 4 inspection command and for debugging."""
    return dict(zip(STRUCTURAL_NAMES, structural_features(text)))
