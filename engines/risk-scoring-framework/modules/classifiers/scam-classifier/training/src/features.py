"""Text feature keys — inference-contract.md sections 2, 3 and 4.

Word tokenization and word n-grams (sections 2 and 3), and character n-grams
(section 4). The sixteen structural features of section 7 are not text features:
they are computed on the raw string, live outside the L2 boundary, and get their
own module.

The `w1:`/`w2:`/`c3:`/`c4:`/`c5:` prefixes are part of the vocabulary key, not a
display detail. They keep the word and character namespaces disjoint, so `w1:the`
and `c3:the` stay distinct features of the same vocabulary.

Everything here consumes `normText` and nothing else. One `normalize()` call per
document feeds both extractors, because two calls is two chances to drift.
"""

from __future__ import annotations

import re

from training.src.normalize import normalize

# Contract section 2: maximal runs of Unicode letters, digits and underscore.
# Python's `\w` on `str` is Unicode-aware. Underscore is included so the
# placeholders from section 1.3 survive as single tokens rather than splitting
# into "url" and friends.
#
# Parity hazard for Milestone 7: the TypeScript side uses `[\p{L}\p{N}_]+`,
# which agrees on the overwhelming majority of code points but not by
# construction — Python's `\w` derives from `str.isalnum()` and admits a few
# characters outside L*/N*. Fixtures must cover non-Latin scripts, combining
# marks, and emoji.
TOKEN_RE = re.compile(r"\w+")

UNIGRAM_PREFIX = "w1:"
BIGRAM_PREFIX = "w2:"

# Contract section 4. Fixed sizes: changing this tuple changes the feature space
# and requires a `schemaVersion` bump (CLAUDE.md, "must not accidentally
# change"). It is also written into `manifest.json` as `charNgrams`.
CHAR_SIZES: tuple[int, ...] = (3, 4, 5)


def char_prefix(n: int) -> str:
    """The vocabulary prefix for character n-grams of size `n` — `c3:`, `c4:`, `c5:`."""
    return f"c{n}:"


def tokenize(norm_text: str) -> list[str]:
    """Tokens of an already-normalized string.

    Empty input gives an empty list, which gives no word features. That is a
    valid state, not an error (contract section 2).
    """
    return TOKEN_RE.findall(norm_text)


def word_ngrams(tokens: list[str]) -> list[str]:
    """Unigrams and bigrams, in document order, with duplicates kept.

    Duplicates are kept because term frequency is a raw count (contract section
    6.1); collapsing to a set here would silently make every count 1.

    Bigrams join adjacent tokens with a single U+0020. No padding, no start/end
    sentinels, so a single-token document yields one unigram and no bigrams.
    """
    features = [UNIGRAM_PREFIX + token for token in tokens]
    features.extend(
        f"{BIGRAM_PREFIX}{first} {second}"
        for first, second in zip(tokens, tokens[1:])
    )
    return features


def char_ngrams(norm_text: str, n: int) -> list[str]:
    """Character n-grams of one size, in document order, with duplicates kept.

    The window slides by one **code point**, not one UTF-16 code unit. Python's
    `list(str)` already yields code points, so this is correct here by accident
    of language; the TypeScript side must use `Array.from` or a surrogate-aware
    scan, because `charAt`/`slice` indexing splits astral characters and breaks
    parity silently (contract section 4, CLAUDE.md "Parity requirement").

    No padding at either end, and windows cross word boundaries freely — the
    single spaces left by section 1.4 are ordinary characters here, and are how
    the model learns word boundaries without explicit sentinels. A string of `L`
    code points yields `max(0, L - n + 1)` n-grams, so text shorter than `n`
    yields none.
    """
    code_points = list(norm_text)
    prefix = char_prefix(n)
    return [
        prefix + "".join(code_points[start : start + n])
        for start in range(len(code_points) - n + 1)
    ]


def char_features(norm_text: str, sizes: tuple[int, ...] = CHAR_SIZES) -> list[str]:
    """Character n-grams for every configured size, smallest size first."""
    features: list[str] = []
    for n in sizes:
        features.extend(char_ngrams(norm_text, n))
    return features


def text_features(norm_text: str, *, char_sizes: tuple[int, ...] = CHAR_SIZES) -> list[str]:
    """Every text feature key for an already-normalized string.

    Word features first, then character features. Order within this list is
    irrelevant to the model — the vocabulary fixes feature indices (contract
    section 5) and term frequency is a count — but it is stable so that
    inspection output reads the same way twice.

    `char_sizes=()` gives the word-only feature space, which is what the
    Milestone 3 baseline was fitted on and what it must still be refittable on.
    """
    return word_ngrams(tokenize(norm_text)) + char_features(norm_text, char_sizes)


def word_analyzer(text: str) -> list[str]:
    """Raw text to word feature keys — the Milestone 3 baseline's analyzer.

    Kept as a module-level function, and kept word-only, for two reasons. It is
    the analyzer pickled inside the baseline artifact, so it has to stay
    importable under this name for that model to load. And the baseline is the
    reference every later milestone is measured against, so it must remain
    refittable from current code rather than surviving only as numbers in
    PROGRESS.md.
    """
    return text_features(normalize(text), char_sizes=())


def full_analyzer(text: str) -> list[str]:
    """Raw text to word *and* character feature keys — the Milestone 4 analyzer.

    Passed as `TfidfVectorizer(analyzer=...)` so that scikit-learn's own
    lowercasing and `token_pattern` are bypassed entirely. Everything the model
    sees has been through inference-contract.md sections 1 to 4 and nothing else.

    Word and character features share one vectorizer, and therefore one
    vocabulary and one L2 normalization. This is not a convenience: contract
    section 6.3 applies L2 across the whole text block, and two vectorizers
    behind a `FeatureUnion` would normalize each block to unit length
    separately. That produces a plausible model with a feature vector the
    browser cannot reproduce, and the metrics would not show it.
    """
    return text_features(normalize(text))
