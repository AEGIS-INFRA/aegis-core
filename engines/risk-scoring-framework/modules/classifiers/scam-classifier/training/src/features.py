"""Word tokenization and word n-grams — inference-contract.md sections 2 and 3.

Milestone 3 is the word-only baseline, so this module stops at word unigrams and
bigrams. Character n-grams (contract section 4) and the sixteen structural
features (section 7) belong to Milestone 4 and are deliberately absent.

The `w1:`/`w2:` prefixes are part of the vocabulary key, not a display detail.
They keep the word and character namespaces disjoint once section 4 lands, so
`w1:the` and `c3:the` stay distinct features.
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


def word_analyzer(text: str) -> list[str]:
    """Raw text to word feature keys — the analyzer handed to scikit-learn.

    Passed as `TfidfVectorizer(analyzer=...)` so that scikit-learn's own
    lowercasing and `token_pattern` are bypassed entirely. The baseline must be
    measured on the pipeline that actually ships, or every later milestone is
    compared against a number that was never reproducible in the browser.
    """
    return word_ngrams(tokenize(normalize(text)))
