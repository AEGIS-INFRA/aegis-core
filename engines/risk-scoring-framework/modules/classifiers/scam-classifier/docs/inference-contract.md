# Inference Contract

The exact, frozen definition of how a raw input string becomes a probability and a
label. Python and TypeScript must both implement **this document**, not each other.

Python is the canonical implementation until TypeScript parity is demonstrated and
recorded in `PROGRESS.md` (Milestone 7). Where the two disagree before that point,
Python is correct by definition.

Once the artifact contract is versioned, an incompatible change here requires a
`schemaVersion` bump in `manifest.json`.

**Status:** frozen as of Milestone 0. Values marked *(measured)* are filled in by the
milestone that measures them.

---

## 0. Overview

```
raw input string
  │
  ├──────────────────────────────► structural features (§7)   computed on RAW text
  │
  ▼
normalization (§1)  ─►  normText
  │
  ├──► word tokenization (§2) ──► word n-grams (§3) ─┐
  │                                                  ├─► vocabulary lookup (§5)
  └──► character n-grams (§4) ──────────────────────┘        │
                                                              ▼
                                                        TF-IDF (§6)
                                                              │
                                                              ▼
                                          assembled feature vector (§8)
                                                              │
                                                              ▼
                                                    model input (§9)
                                                              │
                                                              ▼
                                              probability and label (§10)
```

Two things read the input: normalization (for text features) and structural feature
extraction (for the meta block). **Structural features are computed on the raw string**
— uppercase ratio, newline count, and non-ASCII ratio are all destroyed by
normalization, so they must be measured before it.

---

## 1. Normalization

Applied in exactly this order to produce `normText`.

### 1.1 Unicode normalization
NFKC.

- Python: `unicodedata.normalize("NFKC", s)`
- TypeScript: `s.normalize("NFKC")`

NFKC is chosen over NFC because it folds the compatibility characters scammers use for
evasion — fullwidth Latin, mathematical alphanumerics, ligatures — onto their ASCII
equivalents.

### 1.2 Case
Lowercase, applied **after** NFKC.

- Python: `s.lower()`
- TypeScript: `s.toLowerCase()`

Both follow Unicode default case conversion, including the Greek final-sigma rule.
Known divergence risks (`İ` U+0130, `ß`, `Σ`/`ς`, Turkish dotless `ı`) must appear in
the parity fixtures. If a divergence is found, it is fixed with an explicit code-point
mapping table applied identically in both languages — not by changing one side's
default.

### 1.3 Placeholder substitution
Applied to the lowercased string, in this order. Each match is replaced by the
placeholder token surrounded by single spaces.

| Order | Class | Pattern intent | Replacement |
|---|---|---|---|
| 1 | URL | scheme-qualified or `www.`-prefixed web addresses | `__url__` |
| 2 | Email | local-part `@` domain | `__email__` |
| 3 | Phone | 7+ digit runs with optional separators and leading `+` | `__phone__` |
| 4 | Money | currency symbol or code adjacent to a number | `__money__` |
| 5 | Number | any remaining run of 2+ digits | `__num__` |

Ordering matters: URLs are consumed before emails so that a URL's host is not
mistaken for a domain, and all of the above are consumed before the generic number
rule.

The exact regular expressions are defined once, in Python, and transliterated to
TypeScript with a fixture proving equivalence. They are recorded in the parity report
rather than restated here, so that there is exactly one source of truth.

Single digits survive as literal characters. This is intentional — `1` in `account 1`
carries no signal worth a placeholder, and collapsing it would destroy character
n-grams that do.

### 1.4 Whitespace
Collapse every run of Unicode whitespace to a single U+0020, then trim both ends.

The single space is significant: it is retained inside `normText` and therefore
participates in character n-grams, which is how the model learns word-boundary
patterns without explicit boundary markers.

### 1.5 Result
`normText` is a lowercased, NFKC-normalized, placeholder-substituted, single-spaced
string. It is the sole input to both word and character n-gram extraction.

---

## 2. Word tokenization

Tokens are maximal runs of Unicode letters, digits, and underscore, extracted from
`normText`.

- Python: `re.findall(r"\w+", norm_text)` — Python's `\w` on `str` is Unicode-aware and
  matches letters, digits, and underscore.
- TypeScript: `normText.match(/[\p{L}\p{N}_]+/gu) ?? []`

Underscore is included so the placeholders from §1.3 survive as single tokens.

These two definitions agree on the overwhelming majority of code points but are not
identical by construction — Python's `\w` derives from `str.isalnum()`, which admits a
few characters outside `L*`/`N*`. The parity fixtures must include non-Latin scripts,
combining marks, and emoji. Any surviving disagreement is resolved with an explicit
shared character-class table.

Empty input produces an empty token list, which produces no word features. That is a
valid state, not an error.

---

## 3. Word n-grams

Unigrams and bigrams over the token list.

| n | Feature key |
|---|---|
| 1 | `w1:<token>` |
| 2 | `w2:<tokenA> <tokenB>` |

Bigrams join adjacent tokens with a single U+0020. No sentence padding, no start/end
sentinels. A single-token document produces one unigram and zero bigrams.

The `w1:`/`w2:` prefixes are part of the vocabulary key. They keep the word and
character namespaces disjoint, so `w1:the` and `c3:the` are distinct features.

---

## 4. Character n-grams

Sizes 3, 4, and 5, extracted from `normText` — including the single spaces from §1.4.

| n | Feature key |
|---|---|
| 3 | `c3:<3 code points>` |
| 4 | `c4:<4 code points>` |
| 5 | `c5:<5 code points>` |

Rules:

- The window slides by **one code point**, not one UTF-16 code unit. TypeScript must
  iterate code points (`Array.from(normText)` or an explicit surrogate-aware scan);
  naive `charAt`/`slice` indexing splits astral characters and breaks parity.
- No padding at either end. A `normText` of fewer than `n` code points yields zero
  n-grams of that size.
- Windows cross word boundaries freely. Spaces are ordinary characters here.
- A `normText` of length `L` code points yields `max(0, L - n + 1)` n-grams for each
  `n`.

Character n-grams are what give the classifier robustness to obfuscation and
misspelling, so they are extracted over the full string rather than per-token.

---

## 5. Vocabulary lookup

The vocabulary is a frozen ordered list of feature keys. A key's position in that list
**is** its feature index.

- Keys absent from the vocabulary are dropped silently. Out-of-vocabulary features are
  the normal case after pruning, not an error condition.
- The vocabulary is produced by Milestone 5 and serialized to `vocab.bin` in Milestone
  11. Until then a readable format is acceptable.
- Order is frozen. Reordering the vocabulary invalidates every trained model and
  requires a `schemaVersion` bump.

---

## 6. TF-IDF weighting

### 6.1 Term frequency
Raw count of the feature key in the document. Integer. No sublinear scaling, no
length normalization at this stage.

### 6.2 Inverse document frequency
scikit-learn's smoothed formula, so that the exported values match what the training
pipeline computed:

```
idf(t) = ln( (1 + n) / (1 + df(t)) ) + 1
```

where `n` is the number of training documents and `df(t)` the number of training
documents containing `t`. IDF values are computed once at training time, frozen, and
shipped in `idf.f32` — the browser never recomputes them.

### 6.3 Weight and normalization
```
raw(t)   = tf(t) * idf(t)
text[i]  = raw(t_i) / sqrt( Σ_j raw(t_j)^2 )
```

L2 normalization is applied **across the text block only** (indices `[0, T)`).
Structural features are appended afterwards and are not included in the norm — they
are on a different scale and would otherwise be crushed by documents with many text
features.

If every text feature is out of vocabulary the norm is zero; the text block is left as
all zeros rather than dividing by zero. Classification still proceeds on structural
features alone.

---

## 7. Structural features

Sixteen features, computed on the **raw input string** before any normalization, in
this exact order. `T` is the text feature count; these occupy indices `[T, T+16)`.

| Offset | Name | Definition | Transform |
|---|---|---|---|
| 0 | `charLength` | count of code points | `log1p` |
| 1 | `wordCount` | whitespace-separated runs | `log1p` |
| 2 | `urlCount` | matches of the §1.3 URL pattern | `log1p` |
| 3 | `emailCount` | matches of the §1.3 email pattern | `log1p` |
| 4 | `digitRatio` | digit code points ÷ `charLength` | none |
| 5 | `uppercaseRatio` | uppercase letters ÷ cased letters | none |
| 6 | `punctuationRatio` | punctuation code points ÷ `charLength` | none |
| 7 | `exclamationCount` | count of `!` | `log1p` |
| 8 | `questionCount` | count of `?` | `log1p` |
| 9 | `currencySymbolCount` | count of `$ € £ ¥ ₹ ₦` and `Sc`-category code points | `log1p` |
| 10 | `newlineCount` | count of `\n` | `log1p` |
| 11 | `avgTokenLength` | mean code-point length of whitespace-separated runs | `log1p` |
| 12 | `maxTokenLength` | longest whitespace-separated run | `log1p` |
| 13 | `domainLikeTokenCount` | tokens matching `label.tld` with a 2+ character TLD | `log1p` |
| 14 | `phoneLikeTokenCount` | tokens with 7+ digits after stripping `+ - ( ) space` | `log1p` |
| 15 | `nonAsciiRatio` | code points above U+007F ÷ `charLength` | none |

Rules:

- All ratios are defined as `0.0` when their denominator is zero. Empty input produces
  an all-zero structural block, not a division error.
- `log1p` is the natural logarithm of `1 + x`. It bounds unbounded counts without a
  hand-tuned cap, and `log1p(0) = 0` keeps absent signals at zero.
- Ratio features are already in `[0, 1]` and are used untransformed.
- "Whitespace-separated runs" (features 1, 11, 12) is deliberately a cruder split than
  §2 tokenization — it measures message shape, not vocabulary, and splitting on
  whitespace is what makes a 40-character URL read as one long token.
- After transformation, the whole block is multiplied by `metaFeatureScale` from
  `manifest.json`. That single scalar is the only knob for rebalancing text against
  structure, and it is tuned in Milestone 12 if structural features dominate
  incorrectly.

Character classes, stated as Unicode general categories so that both implementations
can be written from the same definition:

| Feature | Class | TypeScript |
|---|---|---|
| `digitRatio` | `Nd` | `\p{Nd}` |
| `uppercaseRatio` | `Lu` over `Lu`+`Ll`+`Lt` | `\p{Lu}` over `\p{Lu}\p{Ll}\p{Lt}` |
| `punctuationRatio` | `P*` | `\p{P}` |
| `currencySymbolCount` | `Sc` | `\p{Sc}` |

`Nd` rather than "is a digit": Python's `str.isdigit()` is also true of superscripts
and other `No` code points and has no JavaScript equivalent. `Sc` is a superset of the
six symbols named above, which is intended — the category is the definition, the list
is illustrative. `$` is `Sc` and therefore counts toward `currencySymbolCount`, not
`punctuationRatio`.

Two details of counting on the raw string, which §1.3 does not have to state because
it only ever runs on lowercased text:

- **`urlCount` and `emailCount` apply the §1.3 patterns case-insensitively.** Those
  patterns use `[a-z]` classes because §1.2 has already run by the time they are
  applied. On the raw string `HTTP://EXAMPLE.COM` is ordinary input, so the same
  patterns are reused with an ignore-case flag rather than restated — a second
  definition of what a URL is would defeat the point of §1.3 owning it.
- **`domainLikeTokenCount` strips `.,;:!?"'()[]{}<>` from both ends of a token before
  matching**, so a sentence-final `example.com.` and a parenthesised `(example.com)`
  still read as domains. The match is then against the whole stripped token, so
  `HTTP://EXAMPLE.COM` is a URL and not also a domain-like token.

Adding, removing, or reordering a structural feature is a `schemaVersion` change.

---

## 8. Feature vector assembly

```
index range          contents
[0,       T)         text features, vocabulary order, TF-IDF weighted, L2 normalized
[T,   T + 16)        structural features, order above, transformed, × metaFeatureScale
```

Total length `N = T + 16`, recorded in `manifest.json` as `features.total`.

The runtime asserts that the assembled vector length equals `features.total` and fails
loudly on mismatch. A silent length mismatch would produce plausible, wrong
probabilities.

---

## 9. Model input and output

**Input**

| Property | Value |
|---|---|
| Name | `features` |
| Type | `float32` |
| Shape | `[1, N]` |

**Graph**

```
features [1, N] ──► MatMul(W [N, 1]) ──► Add(b [1]) ──► logit [1, 1]
```

An INT8 model stores `W` as int8 with a single float32 scale and decodes it inside the
graph before the same `MatMul → Add`:

```
W_quantized int8 [N, 1] ──► Cast(float32) ──► Mul(W_scale, scalar) ──► W [N, 1]
```

Only the stored weights are decoded; the input, the output and the arithmetic on the
features are the FP32 graph's. Runtimes fold this into a float32 `W` at load, so the
model computes exactly what its dequantized weights say. `DequantizeLinear` is not
used: ONNX Runtime fuses it with `MatMul` into a kernel that also quantizes the
features, and does so in some runtimes and not others.

**Output**

| Property | Value |
|---|---|
| Name | `logit` |
| Type | `float32` |
| Shape | `[1, 1]` |

Binary classification is modelled as a single logit rather than a two-class softmax.
`W` and `b` come directly from scikit-learn's `coef_` and `intercept_`, which for
binary Logistic Regression are already shaped `(1, N)` and `(1,)`.

**Class ordering.** The positive class is `scam`. A larger logit means more scam-like.
`classes: ["legitimate", "scam"]` in the manifest documents this; index 1 is the
modelled class.

---

## 10. Probability and label

**Probability**

```
p = 1 / (1 + exp(-logit / temperature))
```

`temperature` is read from `manifest.json`. It is fitted in Milestone 9 against the
**deployed artifact** — if INT8 ships, temperature is fitted on INT8 outputs, per D6.
An uncalibrated model uses `temperature = 1.0`, which reduces the expression to a
plain sigmoid.

`p` is the calibrated probability that the input is scam. It is the primary output of
this classifier.

**Label**

```
label = p >= threshold ? "scam" : "legitimate"
```

`threshold` is read from `manifest.json`. It is chosen in Milestone 9 or 12 from the
precision/recall trade-off on the validation set, not fixed at 0.5.

Neither `temperature` nor `threshold` may appear as a literal in TypeScript source
(D4).

---

## 11. Manifest

`manifest.json` carries every runtime constant. Illustrative shape — the values are
filled in by the milestones that measure them:

```json
{
  "schemaVersion": 1,
  "modelVersion": "1.0.0",
  "classes": ["legitimate", "scam"],
  "features": {
    "text": 20000,
    "meta": 16,
    "total": 20016
  },
  "charNgrams": [3, 4, 5],
  "wordNgrams": [1, 2],
  "metaFeatureScale": 0.75,
  "temperature": 1.17,
  "threshold": 0.59
}
```

The runtime **must reject a `schemaVersion` it does not implement** rather than
continuing with defaults. A newer artifact loaded by an older runtime is an error, not
a degraded mode.

---

## 12. Worked example

What both implementations do with `"URGENT: confirm at http://bit.ly/x2 or lose $500!"`

| Stage | Result |
|---|---|
| NFKC | unchanged |
| lowercase | `urgent: confirm at http://bit.ly/x2 or lose $500!` |
| placeholders | `urgent: confirm at __url__ or lose __money__ !` |
| whitespace | collapsed and trimmed → `normText` |
| tokens | `urgent`, `confirm`, `at`, `__url__`, `or`, `lose`, `__money__` |
| word features | `w1:urgent` … `w2:urgent confirm`, `w2:confirm at`, … |
| char features | `c3:urg`, `c4:urge`, `c5:urgen`, … sliding over the full `normText` |
| lookup | in-vocabulary keys → indices; the rest dropped |
| TF-IDF | counts × frozen IDF, L2 normalized across `[0, T)` |
| structural | measured on the **raw** string — `uppercaseRatio` sees `URGENT`, which the lowercased text no longer contains |
| vector | `Float32Array[1, N]` |
| model | `MatMul → Add → logit` |
| probability | `sigmoid(logit / temperature)` |
| label | compared against `threshold` |

This example is a documentation aid. The authoritative cases are the fixtures in
`shared/fixtures/`, which both implementations run in Milestone 7.

---

## 13. What may leave the browser

Per D1, and stated here because this is the document engineers consult:

**Permitted:** fetching the static classifier assets (`model.onnx`, `vocab.bin`,
`idf.f32`, `manifest.json`) and the ONNX Runtime WASM engine at startup.

**Forbidden:** transmitting input text, extracted features, active feature indices,
n-grams, or any derivative of user input — to any endpoint, in any telemetry, in any
analytics event, in any remote log, and in any error report.

Local logging of input text is permitted only behind an explicit development flag and
must never be enabled in a production build. Error messages must carry enough context
to diagnose a failure without embedding the classified text.
