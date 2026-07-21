# AEGIS · Ad Creative Extractor — Evaluation Dump

> Transcript of a real evaluation run. Every command below was executed and its
> output pasted verbatim — nothing here is reconstructed. Rendered for a dark
> terminal. Reproduce with the commands in §9.

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                                                                              ║
║   █▀▀█ █▀▀ █▀▀▀ ▀█▀ █▀▀       AD CREATIVE EXTRACTOR                          ║
║   █▄▄█ █▀▀ █ ▀█  █  ▀▀█       evaluation dump                                ║
║   ▀  ▀ ▀▀▀ ▀▀▀▀ ▀▀▀ ▀▀▀                                                      ║
║                                                                              ║
║   generated   2026-07-21T21:22:24Z                                           ║
║   branch      feat/corpus-iframe-srcdoc                                      ║
║   commit      b3dabe8                                                        ║
║   corpus      promotion-test-corpus · 300 pages · 97 promo types             ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝


  WHAT THIS IS
  ────────────
  An in-page SDK that finds promotional surfaces on a web page and hands a
  consumer a structured snapshot of each one. Detection is signal-scored against
  a configurable threshold (default 0.40). Extraction is routed by access mode,
  so what can be read out of a cross-origin iframe differs from what can be read
  out of an inline native card.

  It is evaluated against promotion-test-corpus: 300 generated HTML pages with
  per-page JSON ground truth, 97 promotional types, plus declared NON-promotional
  distractors (cookie banners, login forms, author bios) to catch false positives.
  Fully offline. No real ads, no trackers, no network.


┌──────────────────────────────────────────────────────────────────────────────┐
│ 1 · ENVIRONMENT                                                              │
└──────────────────────────────────────────────────────────────────────────────┘

$ node --version
v22.20.0

$ npm --version
10.9.3

$ npx tsc --version
Version 5.9.3

$ python --version
Python 3.13.14

$ git rev-parse --short HEAD
b3dabe8


┌──────────────────────────────────────────────────────────────────────────────┐
│ 2 · CORPUS INTEGRITY            does the dataset describe itself correctly?  │
└──────────────────────────────────────────────────────────────────────────────┘

$ cd promotion-test-corpus && python generator/validators.py
VALIDATION PASSED · 16665 checks across 300 pages.

   no external resources ......... ok       selectors resolve uniquely .... ok
   no tracker markers ............ ok       annotation counts match DOM ... ok
   every type in taxonomy ........ ok       no duplicate pages ............ ok
   local assets resolve .......... ok       >=1 distractor per page ....... ok

$ python -m pytest tests/ -q
.................                                                       [100%]
17 passed in 46.17s

   This proves only that the CORPUS is self-consistent. It says nothing about
   the extractor. Section 4 is the part that tests the extractor.


┌──────────────────────────────────────────────────────────────────────────────┐
│ 3 · UNIT & INTEGRATION SUITE                          does the code behave?  │
└──────────────────────────────────────────────────────────────────────────────┘

$ npm run check          # tsc --noEmit && vitest run

 ✓ test/fixtures/access-modes/access-modes.test.ts   (73 tests)   229ms
 ✓ test/fixtures/disclosure/vocabulary.test.ts       (49 tests)    36ms
 ✓ test/fixtures/disclosure/disclosure.test.ts       (41 tests)   114ms
 ✓ src/features/geometry.test.ts                     (29 tests)    50ms
 ✓ src/pipeline/CreativeDetectionPipeline.test.ts    (22 tests)    28ms
 ✓ src/grouper/CandidateGrouper.test.ts              (19 tests)   137ms
 ✓ src/features/extract-features.test.ts             (19 tests)    83ms
 ✓ src/extraction/cross-origin-iframe/…test.ts       (15 tests)    86ms
 ✓ src/extraction/dom-subtree/DomSubtreeExtractor…   (13 tests)   107ms
 ✓ test/fixtures/fixture.test.ts                     (13 tests)    37ms
 ✓ src/resolver/AccessModeResolver.test.ts           (12 tests)     8ms
 ✓ src/capture/RegionCaptureService.test.ts          (11 tests)    15ms
 ✓ src/features/attributes.test.ts                   (11 tests)    35ms
 ✓ src/features/frame-content.test.ts                 (9 tests)    35ms
 ✓ src/features/disclosure.test.ts                    (9 tests)    56ms
 ✓ src/features/promotional.test.ts                   (9 tests)    58ms
 ✓ src/detector/CandidateDetector.test.ts             (8 tests)   150ms
 ✓ src/observer/PageObserver.test.ts                  (8 tests)    28ms
 ✓ src/scoring/scorer-breakdown.test.ts               (8 tests)     8ms
 ✓ src/store/SnapshotStore.test.ts                    (8 tests)     6ms
 ✓ test/fixtures/acceptance.test.ts                   (7 tests)   158ms
 ✓ src/orchestrator/AegisDetectionOrchestrator…       (6 tests)    59ms
 ✓ src/events/CreativeEvents.test.ts                  (6 tests)    26ms
 ✓ src/detector/CandidateDetector.dedup.test.ts       (5 tests)   223ms
 ✓ test/perf/perf-budget.test.ts                      (4 tests)   332ms
 ✓ src/extraction/dom-subtree/frame-extraction…       (4 tests)    69ms
 ✓ src/scoring/signal-registry.test.ts                (4 tests)    21ms
 ✓ src/extraction/ExtractionNotes.test.ts             (3 tests)    13ms
   … 22 further files

 Test Files  50 passed (50)
      Tests  581 passed (581)
   Duration  17.37s


┌──────────────────────────────────────────────────────────────────────────────┐
│ 4 · CORPUS DETECTION SCAN                              does it find real ads? │
└──────────────────────────────────────────────────────────────────────────────┘

$ npm run corpus:scan

 ✓ test/corpus/detection-baseline.test.ts  (5 tests)  9411ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Duration  11.49s


  RUN ─────────────────────────────────────────────────────────────────────────
    pages scanned .................  300
    corpus size ...................  3069.5 KB
    wall clock ....................  9.21 s
    detector total ................  6.53 s
    per page  mean / median / max .  21.8 / 20.7 / 53.6 ms
    environment ...................  happy-dom (no layout engine — see §8)

  ACCURACY ────────────────────────────────────────────────────────────────────
    expected ads ..................  1722
    detected ads ..................  1618
    ACCURACY (recall) .............  93.96%   █████████▍
                                              └ 104 instances missed

  PRECISION ───────────────────────────────────────────────────────────────────
    detections emitted ............  1550
      exact .......................  1437     on, or inside, an annotated root
      container ...................    96     encloses a root — right region,
                                              too coarse (see §8)
      distractor ..................     0     fired on a declared NON-ad
      spurious ....................    17     matched nothing annotated
    PRECISION (exact / emitted) ...  92.71%   █████████▎

  DISTRIBUTION ────────────────────────────────────────────────────────────────
    pages at 100% recall ..........  218 / 300   (72.7%)  ███████▎
    pages at   0% recall ..........    2 / 300   ( 0.7%)  ▏
    types covered .................   97
    types never detected ..........    0


┌──────────────────────────────────────────────────────────────────────────────┐
│ 5 · PER-TYPE BREAKDOWN                    full 97-row table in results.md    │
└──────────────────────────────────────────────────────────────────────────────┘

  STRONGEST
    TYPE                        DETECTED    ACCURACY
    leaderboard_ad ..........     59/59      100.0%   ██████████
    newsletter_promotion ....     56/56      100.0%   ██████████
    display_banner ..........     55/55      100.0%   ██████████
    affiliate_link ..........     53/53      100.0%   ██████████
    affiliate_product_card ..     53/53      100.0%   ██████████
    sidebar_ad ..............     51/51      100.0%   ██████████
    inline_ad ...............     47/47      100.0%   ██████████
    sponsored_article .......     47/47      100.0%   ██████████

  WEAKEST
    TYPE                        DETECTED    ACCURACY
    lead_generation_form ....     11/17       64.7%   ██████▍
    free_trial_offer ........      6/11       54.5%   █████▍
    premium_upgrade .........      6/12       50.0%   █████
    course_promotion ........      5/10       50.0%   █████
    related_product_promo ...      5/12       41.7%   ████▏
    promotional_notification       4/14       28.6%   ██▊
    sponsored_navigation_item      1/4        25.0%   ██▌
    promotional_badge .......      2/9        22.2%   ██▏

    promotional_badge instances are two-word spans reading "New", "Sale" or
    "Deal". Detecting those would cost more precision than it is worth; they
    should probably be accepted as out of reach.


┌──────────────────────────────────────────────────────────────────────────────┐
│ 6 · PER-PAGE SAMPLE                        first 6 of 300 — full in results.md│
└──────────────────────────────────────────────────────────────────────────────┘

  PAGE        CATEGORY            SIZE      DUR     EXP  DET   ACC
  page-0001   news_publication    11.8 KB   51 ms    12   11    92%
  page-0002   blog                 9.6 KB   23 ms     2    2   100%
  page-0003   online_store        10.6 KB   19 ms    10    9    90%
  page-0004   product_review       8.7 KB   13 ms     4    3    75%
  page-0005   search_engine       14.2 KB   24 ms     9    9   100%
  page-0006   social_media_feed   11.4 KB   25 ms     7    6    86%


┌──────────────────────────────────────────────────────────────────────────────┐
│ 7 · PROGRESSION                                          how it got here     │
└──────────────────────────────────────────────────────────────────────────────┘

  STAGE                       ACCURACY  PRECISION   WHAT CHANGED
  baseline .................    33.6%     83.1%     first measurement ever taken
  12.0 disclosure proximity     26.9%     95.5%     killed 83 false positives
  12.1 disclosure vocabulary    56.3%     96.3%     3 keywords → real-world set
  12.4 promotional_language     66.3%     94.9%     offer/urgency/social phrasing
  12.2 weak vocabulary tier     68.1%     95.1%     needs-corroboration terms
  12.3 threshold gap .......    71.7%     95.3%     301 roots stuck at 0.35
  H7 offer labels ..........    76.6%     95.4%     subscribe, clearance, upgrade
  H3 frame-aware ...........    77.8%     95.6%     srcdoc/nested 0% → 100%
  ▶ element-boundary fix ...    85.9%     92.4%     BUG: textContent fused words
  H5 alt / title ...........    86.9%     92.6%     image ads carry alt disclosure
  H8 social-proof patterns .    89.5%     92.5%     "Bestseller", "12,000+"
  H9 CTA verbs + prize .....    93.96%    92.7%     "Book now" was unrecognised
  ────────────────────────────────────────────────────────────────────────────
  CURRENT ..................    93.96%    92.71%

  Note what actually moved the number. Almost none of it was new signal TYPES —
  four of the five largest gains were defects in reading text that was already
  sitting on the page:

    · textContent fuses text across element boundaries, so \b-anchored patterns
      silently stopped matching. Worth 8.1pp on its own. It was found inside
      frames first and dismissed as cosmetic; that judgement was wrong.
    · The detector knew 3 disclosure keywords. Publishers use ~50.
    · Every missed image ad carried its disclosure in alt, which nothing read.
    · Patterns missed real copy by one character: best[- ]seller vs "Bestseller",
      [\d,]+ vs "12,000+", a CTA list with no "Book now".

  The precision dip at the boundary fix is granularity, not new false positives —
  see §8.


┌──────────────────────────────────────────────────────────────────────────────┐
│ 8 · HOW TO READ THESE NUMBERS                    caveats, stated plainly     │
└──────────────────────────────────────────────────────────────────────────────┘

  ▸ THE CORPUS IS SYNTHETIC, AND THAT CUTS BOTH WAYS.
    300 generated pages from a fixed vocabulary pool. A detector tuned against it
    will flatter itself. The disclosure terms were deliberately sourced from real
    convention (Instagram's "Paid partnership", FTC affiliate wording, broadcast
    "Presented by") rather than copied from the generator — but the risk of
    over-fitting is real and unresolved. 93.96% here is NOT a claim about 93.96%
    on real pages.

  ▸ TWO SIGNALS NEVER FIRE IN THIS ENVIRONMENT.
    happy-dom has no layout engine, so sticky_placement and standard_ad_dimensions
    are largely unvalidated. Geometry needs a real browser. Until that runs, any
    claim about position- or size-based detection is untested.

  ▸ "PRECISION" PENALISES BEING CORRECT-BUT-COARSE.
    It counts exact / emitted. The 96 "container" detections found the right
    region but landed on an ancestor of the ad rather than the ad root. They are
    not false positives. Genuine false positives are the 17 "spurious" — about
    1.1% of emissions. Read precision as ~92.7% strict, ~98.9% lenient.

  ▸ ZERO DISTRACTOR HITS IS THE NUMBER TO TRUST MOST.
    Across 300 pages of deliberately confusing non-promotional content — cookie
    banners, login forms, author bios, share bars — the detector fired on NONE of
    them. That surface was designed to catch false positives and it caught none.

  ▸ 104 INSTANCES ARE STILL MISSED.
    Concentrated in promotional_badge (two-word spans), promotional_notification
    and lead_generation_form. Not all of them should be chased.

  ▸ THE PERF SUITE IS WALL-CLOCK BASED AND FLAKES UNDER LOAD.
    It passed on this run. It has failed on others with no code change. Do not
    read it as a stable benchmark. Per-page timings in §4 carry the same caveat.

  ▸ A REGEX-ESCAPING BUG LANDED THREE TIMES DURING THIS WORK.
    Patterns assembled from strings need doubled backslashes; regex literals do
    not. Each time the doubling was missed the pattern matched NOTHING while the
    signal appeared to work. All three are fixed, and the fix is pinned by tests,
    but the file still mixes both conventions. Anyone adding a pattern should
    standardise on literals first.


┌──────────────────────────────────────────────────────────────────────────────┐
│ 9 · REPRODUCE                                                                │
└──────────────────────────────────────────────────────────────────────────────┘

  git clone https://github.com/AEGIS-INFRA/aegis-core.git
  cd aegis-core/engines/ad-creative-extractor
  npm ci

  # corpus integrity
  cd promotion-test-corpus
  pip install -r requirements.txt
  python generator/validators.py
  python -m pytest tests/ -q
  cd ..

  # code correctness  (typecheck + 581 tests)
  npm run check

  # detection performance over 300 pages
  npm run corpus:scan

  # outputs
  #   test/corpus/results.md    full report: run summary, aggregate,
  #                             300-row per-page table, per-type accuracy
  #   test/corpus/results.json  same data, machine-readable, for diffing runs

  The corpus is deterministic. Regenerate it byte-for-byte with:
    python generator/generate.py --count 300 --seed 20260720 --validate
```
