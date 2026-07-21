# Corpus detection baseline

Runs the real detector over all 300 pages of `promotion-test-corpus/` and scores
what it finds against the corpus's own annotations.

```bash
npm run corpus:scan     # writes results.md + results.json in this directory
```

Before this existed the corpus had never been pointed at the extractor it was
built to test — `pytest` only checked that the generator was self-consistent, and
nothing in TypeScript referenced the corpus at all.

## Report, not a gate

Recall is expected to be low and **must not** be asserted against a threshold.
The corpus carries 97 promotional types; the extractor has 10 signals. Whole
families — `countdown_promotion`, `scarcity_message`, `price_anchor_promotion`,
`advertorial` — have no corresponding signal and cannot be detected by
construction. A pass/fail gate here would be permanently red and quickly ignored.

The useful output is the **undetectable-types table**: a ranked signal-development
backlog derived from data rather than guesswork.

It runs behind its own config (`vitest.corpus.config.ts`) so `npm run check`
stays fast; the default config excludes `test/corpus/**`.

## Where results land

| file | contents |
|---|---|
| `results.md` | run summary, aggregate table, per-page table (300 rows), undetectable-type backlog, accuracy by type |
| `results.json` | same data machine-readable, for diffing runs |

`results.md` sections, in order: **Run summary** (timing, corpus size,
environment) → **Aggregate results** (expected/detected/accuracy, precision, the
four detection buckets) → **Per-page results** (one row per page: size, start,
end, detector duration, expected, detected, accuracy) → **Types never detected**
→ **Accuracy by type**.

Per-page `Start`/`End`/`Duration` time the detector run only — the page read and
DOM mount sit outside the timed window, so the number reflects detection cost
rather than fixture I/O.

Both are **committed**, so a change in detection behaviour shows up as a diff in
review rather than having to be reproduced locally. Re-run the scan and commit
the updated `results.md` whenever detection changes.

They deliberately do **not** live in `promotion-test-corpus/reports/` —
`clean_output()` wipes that directory on every regeneration and would delete
them.

## How matching works

Each annotation instance carries a `css_selector` (`#promo-003`), so detections
map to ground truth by element identity — no fuzzy matching. Every detection
lands in exactly one bucket:

| bucket | meaning |
|---|---|
| `exact` | detection is an annotated root, or sits inside one (`closest` walks self-then-ancestors) |
| `container` | detection *encloses* annotated roots — right region, too coarse |
| `distractor` | detection hit an element the corpus explicitly marks non-promotional |
| `spurious` | detection matched nothing annotated |

`CandidateDetector.reset()` is called per page. The fingerprint dedup store
persists across `start()`/`stop()` by design, and without the reset a page
sharing markup with an earlier one would silently under-detect.

## Known distortions

Structural, not defects:

- **happy-dom has no layout engine**, so `sticky_placement` and
  `standard_ad_dimensions` under-fire. The corpus README flags the same.
- The frame types return empty snapshots and `shadow_dom_ad` hides content behind
  a shadow root — that is what those types were added to prove.

## Reading the current baseline

Detection and extraction are **not** the same thing, and the non-DOM types make
that visible. `shadow_dom_ad` and `video_ad_container` are detected 100% of the
time — their host elements carry an `aria-label` disclosure — yet the extractor
reads nothing from either. High recall here does not mean the creative was
captured; see `test/fixtures/access-modes/` for what actually comes back.

Conversely `same_origin_frame_ad` scores 0.28 (ad-class + dimensions, no
disclosure) and never crosses the 0.40 threshold, so it is never detected at all.
