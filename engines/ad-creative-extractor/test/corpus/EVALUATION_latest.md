# AEGIS · Ad Creative Extractor — Evaluation Dump

```
╔══════════════════════════════════════════════════════════════════════════════╗
║                                                                              ║
║   █▀▀█ █▀▀ █▀▀▀ ▀█▀ █▀▀       AD CREATIVE EXTRACTOR                          ║
║   █▄▄█ █▀▀ █ ▀█  █  ▀▀█       evaluation dump                                ║
║   ▀  ▀ ▀▀▀ ▀▀▀▀ ▀▀▀ ▀▀▀                                                      ║
║                                                                              ║
║   generated   2026-07-23T16:41:21Z                                           ║
║   branch      feat/corpus-iframe-srcdoc                                      ║
║   commit      38ffd4d                                                        ║
║   corpus      promotion-test-corpus · 300 pages · 97 promo types               ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝


  WHAT THIS IS
  ────────────
  An in-page SDK that finds promotional surfaces on a web page and hands a
  consumer a structured snapshot of each one. Detection is signal-scored against
  a configurable threshold (default 0.40). Extraction is routed by access mode,
  so what can be read out of a cross-origin iframe differs from what can be read
  out of an inline native card.

  It is evaluated against promotion-test-corpus: 300 HTML pages with
  per-page JSON ground truth, 97 promotional types, plus declared NON-promotional
  distractors (cookie banners, login forms, author bios) to catch false positives.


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
38ffd4d


┌──────────────────────────────────────────────────────────────────────────────┐
│ 2 · CORPUS INTEGRITY                                                         │
└──────────────────────────────────────────────────────────────────────────────┘

$ cd promotion-test-corpus && python generator/validators.py
VALIDATION PASSED · 16665 checks across 300 pages.

   no external resources ......... ok       selectors resolve uniquely .... ok
   no tracker markers ............ ok       annotation counts match DOM ... ok
   every type in taxonomy ........ ok       no duplicate pages ............ ok
   local assets resolve .......... ok       >=1 distractor per page ....... ok

$ python -m pytest tests/ -q
.................                                      [100%]
17 passed in 118.10s


┌──────────────────────────────────────────────────────────────────────────────┐
│ 3 · UNIT & INTEGRATION SUITE                                                 │
└──────────────────────────────────────────────────────────────────────────────┘

$ npx tsc --noEmit
(clean — no type errors)

$ npx vitest run --exclude "**/perf/**"

 ✓ test/fixtures/access-modes/access-modes.test.…  (73 tests)  1193ms
 ✓ test/fixtures/disclosure/vocabulary.test.ts     (49 tests)   200ms
 ✓ test/fixtures/disclosure/disclosure.test.ts     (41 tests)   730ms
 ✓ src/features/geometry.test.ts                   (29 tests)   166ms
 ✓ src/features/cta-and-prize.test.ts              (22 tests)   173ms
 ✓ src/pipeline/CreativeDetectionPipeline.test.ts  (22 tests)   105ms
 ✓ src/features/social-proof.test.ts               (20 tests)   267ms
 ✓ src/grouper/CandidateGrouper.test.ts            (19 tests)   589ms
 ✓ src/features/extract-features.test.ts           (19 tests)   296ms
 ✓ src/extraction/cross-origin-iframe/CrossOrigi…  (15 tests)   655ms
 ✓ src/extraction/dom-subtree/DomSubtreeExtracto…  (13 tests)   438ms
 ✓ test/fixtures/fixture.test.ts                   (13 tests)   218ms
 ✓ src/resolver/AccessModeResolver.test.ts         (12 tests)    32ms
 ✓ src/features/attributes.test.ts                 (11 tests)   161ms
 ✓ src/capture/RegionCaptureService.test.ts        (11 tests)    19ms
 ✓ src/features/disclosure.test.ts                 ( 9 tests)   228ms
 ✓ src/features/promotional.test.ts                ( 9 tests)   214ms
 ✓ src/features/frame-content.test.ts              ( 9 tests)   128ms
 ✓ src/scoring/scorer.test.ts                      ( 9 tests)    34ms
 ✓ src/config/resolve.test.ts                      ( 9 tests)    34ms
 ✓ src/detector/CandidateDetector.test.ts          ( 8 tests)   657ms
 ✓ src/observer/PageObserver.test.ts               ( 8 tests)   159ms
 ✓ src/extraction/dom-subtree/extractLinkUrls.te…  ( 8 tests)   105ms
 ✓ src/scoring/scorer-breakdown.test.ts            ( 8 tests)    73ms
 ✓ src/extraction/dom-subtree/extractDomText.tes…  ( 8 tests)    60ms
 ✓ src/extraction/remaining/VideoContainerExtrac…  ( 8 tests)    41ms
 ✓ src/store/SnapshotStore.test.ts                 ( 8 tests)    18ms
 ✓ test/fixtures/acceptance.test.ts                ( 7 tests)   715ms
   … 21 further files

 Test Files  49 passed (49)
      Tests  577 passed (577)
   Duration  81.40s


┌──────────────────────────────────────────────────────────────────────────────┐
│ 4 · CORPUS DETECTION SCAN                                                    │
└──────────────────────────────────────────────────────────────────────────────┘

$ npm run corpus:scan

 ✓ test/corpus/detection-baseline.test.ts  (5 tests)  29078ms

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Duration  35.86s


  RUN ──────────────────────────────────────────────────────────────────────────
    pages scanned ...................  300
    corpus size .....................  3069.5 KB
    wall clock ......................  28.59 s
    detector total ..................  20.51 s
    per page  mean / median / max ...  68.4 / 59.7 / 299.8 ms
    per page  p75 / p90 / p95 .......  83.0 / 115.8 / 142.9 ms
    environment .....................  happy-dom (no layout engine)

  ACCURACY ─────────────────────────────────────────────────────────────────────
    expected ads ....................  1722
    detected ads ....................  1613
    ACCURACY (recall) ...............  93.67%   █████████▍

  PRECISION ────────────────────────────────────────────────────────────────────
    detections emitted ..............  1557
      exact .........................  1449
      container .....................  90
      distractor ....................  0
      spurious ......................  18
    PRECISION (exact / emitted) .....  93.06%   █████████▎

  DISTRIBUTION ─────────────────────────────────────────────────────────────────
    pages at 100% recall ............  213 / 300   (71.0%)  ███████▏
    pages at   0% recall ............    2 / 300   ( 0.7%)  ▏
    types covered ...................  97
    types never detected ............  0


┌──────────────────────────────────────────────────────────────────────────────┐
│ 5 · PER-TYPE BREAKDOWN                      full 97-row table in results.md  │
└──────────────────────────────────────────────────────────────────────────────┘

  STRONGEST
    TYPE                        DETECTED    ACCURACY
    leaderboard_ad .........    59/59   100.0%   ██████████
    newsletter_promotion ...    56/56   100.0%   ██████████
    display_banner .........    55/55   100.0%   ██████████
    affiliate_link .........    53/53   100.0%   ██████████
    affiliate_product_card .    53/53   100.0%   ██████████
    sidebar_ad .............    51/51   100.0%   ██████████
    inline_ad ..............    47/47   100.0%   ██████████
    sponsored_article ......    47/47   100.0%   ██████████

  WEAKEST
    TYPE                        DETECTED    ACCURACY
    cross_sell .............     7/11    63.6%   ██████▍
    free_trial_offer .......     6/11    54.5%   █████▌
    premium_upgrade ........     6/12    50.0%   █████
    course_promotion .......     5/10    50.0%   █████
    related_product_promo… .     4/12    33.3%   ███▍
    promotional_notificat… .     4/14    28.6%   ██▉
    sponsored_navigation_… .      1/4    25.0%   ██▌
    promotional_badge ......      1/9    11.1%   █▏


┌──────────────────────────────────────────────────────────────────────────────┐
│ 6 · PER-PAGE RESULTS            first 30 + last 10 · full 300 in results.md  │
└──────────────────────────────────────────────────────────────────────────────┘

  PAGE        CATEGORY                 SIZE     DUR   EXP  DET    ACC
  page-0001   news_publication      11.8 KB  300 ms   12   11    92%
  page-0002   blog                   9.6 KB  100 ms    2    2   100%
  page-0003   online_store          10.6 KB  183 ms   10    9    90%
  page-0004   product_review         8.7 KB   72 ms    4    3    75%
  page-0005   search_engine         14.2 KB  184 ms    9    9   100%
  page-0006   social_media_feed     11.4 KB  154 ms    7    6    86%
  page-0007   video_platform         7.3 KB   91 ms    2    2   100%
  page-0008   streaming_service      7.9 KB   79 ms    2    2   100%
  page-0009   recipe                 7.2 KB   44 ms    1    1   100%
  page-0010   travel_booking        12.6 KB  116 ms    7    7   100%
  page-0011   hotel                 12.5 KB   90 ms    7    5    71%
  page-0012   airline               11.1 KB   76 ms    6    6   100%
  page-0013   restaurant             6.9 KB   70 ms    3    3   100%
  page-0014   food_delivery         10.7 KB   69 ms   10   10   100%
  page-0015   real_estate           13.6 KB  202 ms   14   14   100%
  page-0016   job_board              9.1 KB   76 ms    4    4   100%
  page-0017   university            15.3 KB  145 ms   14   12    86%
  page-0018   online_course         11.5 KB   95 ms    3    3   100%
  page-0019   documentation          9.5 KB  245 ms    3    3   100%
  page-0020   developer_blog         7.0 KB   41 ms    1    1   100%
  page-0021   saas_landing          11.1 KB   53 ms    8    8   100%
  page-0022   business_dashboard     8.4 KB  125 ms    4    4   100%
  page-0023   banking                8.9 KB  117 ms    1    0     0%
  page-0024   insurance              8.7 KB   78 ms    4    4   100%
  page-0025   personal_finance_bl   10.1 KB   97 ms    2    2   100%
  page-0026   healthcare_info        8.2 KB   96 ms    2    2   100%
  page-0027   fitness                6.4 KB   28 ms    1    1   100%
  page-0028   sports_news            9.9 KB   93 ms    5    5   100%
  page-0029   gaming_community       7.7 KB   48 ms    2    2   100%
  page-0030   forum                 14.4 KB  153 ms   12   11    92%
       ⋯
       ⋯
       ⋯
  page-0291   book_review           10.5 KB   59 ms    7    6    86%
  page-0292   magazine              11.0 KB   49 ms    5    4    80%
  page-0293   classifieds           11.9 KB   58 ms    5    4    80%
  page-0294   comparison            10.8 KB   41 ms    6    6   100%
  page-0295   news_publication       9.4 KB   42 ms    6    6   100%
  page-0296   blog                   9.2 KB   39 ms    4    4   100%
  page-0297   online_store          11.5 KB   39 ms    8    8   100%
  page-0298   product_review         8.4 KB   38 ms    3    3   100%
  page-0299   search_engine         12.2 KB   47 ms   10    9    90%
  page-0300   social_media_feed      5.9 KB   27 ms    1    1   100%


┌──────────────────────────────────────────────────────────────────────────────┐
│ 7 · REPRODUCE                                                                │
└──────────────────────────────────────────────────────────────────────────────┘

  git clone https://github.com/AEGIS-INFRA/aegis-core.git
  cd aegis-core/engines/ad-creative-extractor
  npm ci

  # regenerate this whole dump in one step
  python test/corpus/generate_evaluation.py

  # …or run the stages by hand:
  cd promotion-test-corpus
  pip install -r requirements.txt
  python generator/validators.py          # corpus integrity
  python -m pytest tests/ -q
  cd ..
  npm run check                           # full gate: typecheck + all tests
  npm run corpus:scan                     # detection over 300 pages

  # outputs
  #   test/corpus/results.md    full report: run summary, aggregate,
  #                             300-row per-page table, per-type accuracy
  #   test/corpus/results.json  same data, machine-readable, for diffing runs

  The corpus is deterministic. Regenerate it byte-for-byte with:
    python generator/generate.py --count 300 --seed 20260720 --validate
```
