# AEGIS · Ad Creative Extractor — Evaluation Dump

> Transcript of a real evaluation run. Every command below was executed and its
> output pasted verbatim — nothing here is reconstructed. Rendered for a dark
> terminal. Reproduce with the commands in §7.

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
    environment ...................  happy-dom (no layout engine)

  ACCURACY ────────────────────────────────────────────────────────────────────
    expected ads ..................  1722
    detected ads ..................  1618
    ACCURACY (recall) .............  93.96%   █████████▍
                                              └ 104 instances missed

  PRECISION ───────────────────────────────────────────────────────────────────
    detections emitted ............  1550
      exact .......................  1437     on, or inside, an annotated root
      container ...................    96     encloses a root — right region,
                                              too coarse, not a false positive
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
│ 6 · PER-PAGE RESULTS                             all 300 pages               │
└──────────────────────────────────────────────────────────────────────────────┘

  PAGE        CATEGORY                 SIZE     DUR   EXP  DET    ACC
  page-0001   news_publication       11.8 KB   51 ms   12   11    92%
  page-0002   blog                    9.6 KB   23 ms    2    2   100%
  page-0003   online_store           10.6 KB   19 ms   10    9    90%
  page-0004   product_review          8.7 KB   13 ms    4    3    75%
  page-0005   search_engine          14.2 KB   24 ms    9    9   100%
  page-0006   social_media_feed      11.4 KB   25 ms    7    6    86%
  page-0007   video_platform          7.3 KB    9 ms    2    2   100%
  page-0008   streaming_service       7.9 KB   13 ms    2    2   100%
  page-0009   recipe                  7.2 KB    6 ms    1    1   100%
  page-0010   travel_booking         12.6 KB   16 ms    7    7   100%
  page-0011   hotel                  12.5 KB   18 ms    7    5    71%
  page-0012   airline                11.1 KB   21 ms    6    6   100%
  page-0013   restaurant              6.9 KB   11 ms    3    3   100%
  page-0014   food_delivery          10.7 KB   12 ms   10   10   100%
  page-0015   real_estate            13.6 KB   22 ms   14   14   100%
  page-0016   job_board               9.1 KB    9 ms    4    4   100%
  page-0017   university             15.3 KB   23 ms   14   12    86%
  page-0018   online_course          11.5 KB   12 ms    3    3   100%
  page-0019   documentation           9.5 KB   13 ms    3    3   100%
  page-0020   developer_blog          7.0 KB   11 ms    1    1   100%
  page-0021   saas_landing           11.1 KB   12 ms    8    8   100%
  page-0022   business_dashboard      8.4 KB   13 ms    4    4   100%
  page-0023   banking                 8.9 KB   15 ms    1    0     0%
  page-0024   insurance               8.7 KB    9 ms    4    4   100%
  page-0025   personal_finance_bl    10.1 KB   14 ms    2    2   100%
  page-0026   healthcare_info         8.2 KB    6 ms    2    2   100%
  page-0027   fitness                 6.4 KB    7 ms    1    1   100%
  page-0028   sports_news             9.9 KB   16 ms    5    5   100%
  page-0029   gaming_community        7.7 KB   12 ms    2    2   100%
  page-0030   forum                  14.4 KB   14 ms   12   11    92%
  page-0031   event                   8.3 KB    9 ms    3    3   100%
  page-0032   conference              9.7 KB    6 ms    4    4   100%
  page-0033   charity                 9.9 KB   16 ms    2    2   100%
  page-0034   government_portal      13.0 KB   10 ms    8    8   100%
  page-0035   local_business         10.8 KB   14 ms    8    7    88%
  page-0036   portfolio               9.6 KB   10 ms    5    5   100%
  page-0037   podcast                10.4 KB   12 ms    3    3   100%
  page-0038   music                  11.4 KB   16 ms    8    8   100%
  page-0039   book_review            10.5 KB    8 ms    4    4   100%
  page-0040   magazine                8.6 KB   14 ms    5    4    80%
  page-0041   classifieds             9.5 KB    6 ms    4    4   100%
  page-0042   comparison             13.1 KB   13 ms    8    8   100%
  page-0043   news_publication        8.6 KB    7 ms    4    4   100%
  page-0044   blog                    7.8 KB    7 ms    4    3    75%
  page-0045   online_store           13.9 KB   19 ms    8    6    75%
  page-0046   product_review          7.9 KB    8 ms    3    3   100%
  page-0047   search_engine          17.7 KB   23 ms   13   11    85%
  page-0048   social_media_feed      11.8 KB   14 ms   10    9    90%
  page-0049   video_platform          9.4 KB   13 ms    6    6   100%
  page-0050   streaming_service      13.3 KB   46 ms   11   11   100%
  page-0051   recipe                 11.3 KB   39 ms    9    9   100%
  page-0052   travel_booking         13.9 KB   37 ms    8    7    88%
  page-0053   hotel                  10.4 KB   40 ms    7    7   100%
  page-0054   airline                 9.9 KB   30 ms    4    3    75%
  page-0055   restaurant             10.2 KB   35 ms    8    8   100%
  page-0056   food_delivery           9.4 KB   21 ms    5    5   100%
  page-0057   real_estate             9.4 KB   19 ms    4    4   100%
  page-0058   job_board              10.9 KB   36 ms    6    6   100%
  page-0059   university             10.6 KB   36 ms    8    6    75%
  page-0060   online_course           6.8 KB   14 ms    1    1   100%
  page-0061   documentation           9.2 KB   34 ms    5    4    80%
  page-0062   developer_blog         11.5 KB   37 ms    5    5   100%
  page-0063   saas_landing            6.9 KB   16 ms    2    2   100%
  page-0064   business_dashboard      8.9 KB   30 ms    3    3   100%
  page-0065   banking                 9.1 KB   20 ms    5    5   100%
  page-0066   insurance               8.5 KB   23 ms    4    3    75%
  page-0067   personal_finance_bl     8.0 KB   28 ms    3    3   100%
  page-0068   healthcare_info         6.6 KB   14 ms    1    1   100%
  page-0069   fitness                12.6 KB   32 ms    6    6   100%
  page-0070   sports_news             8.2 KB   28 ms    2    1    50%
  page-0071   gaming_community       11.7 KB   32 ms    3    3   100%
  page-0072   forum                  12.5 KB   40 ms    7    7   100%
  page-0073   event                   7.8 KB   19 ms    3    3   100%
  page-0074   conference             13.6 KB   17 ms   11   11   100%
  page-0075   charity                 8.9 KB   21 ms    4    4   100%
  page-0076   government_portal      11.1 KB   22 ms    2    2   100%
  page-0077   local_business         14.7 KB   34 ms    9    8    89%
  page-0078   portfolio              14.5 KB   35 ms   13   13   100%
  page-0079   podcast                 8.9 KB   17 ms    3    3   100%
  page-0080   music                   9.9 KB   23 ms    5    5   100%
  page-0081   book_review            10.5 KB   16 ms    8    8   100%
  page-0082   magazine                8.9 KB   32 ms    6    5    83%
  page-0083   classifieds             9.3 KB   32 ms    1    1   100%
  page-0084   comparison              7.0 KB   13 ms    1    1   100%
  page-0085   news_publication       10.1 KB   21 ms    4    4   100%
  page-0086   blog                    9.9 KB   11 ms    9    9   100%
  page-0087   online_store            9.3 KB   16 ms    4    3    75%
  page-0088   product_review         11.7 KB   25 ms    8    8   100%
  page-0089   search_engine          11.5 KB   33 ms   10   10   100%
  page-0090   social_media_feed       8.0 KB    9 ms    2    2   100%
  page-0091   video_platform         11.5 KB   20 ms    8    7    88%
  page-0092   streaming_service      13.0 KB   29 ms    5    4    80%
  page-0093   recipe                  7.8 KB   20 ms    4    4   100%
  page-0094   travel_booking          9.3 KB   26 ms    4    4   100%
  page-0095   hotel                   8.7 KB   12 ms    3    3   100%
  page-0096   airline                 8.9 KB   22 ms    8    8   100%
  page-0097   restaurant              7.3 KB   19 ms    3    3   100%
  page-0098   food_delivery           7.2 KB   13 ms    2    2   100%
  page-0099   real_estate             7.0 KB   13 ms    1    1   100%
  page-0100   job_board              12.5 KB   17 ms   10   10   100%
  page-0101   university             10.5 KB   28 ms    1    1   100%
  page-0102   online_course          10.0 KB   13 ms    8    7    88%
  page-0103   documentation           7.6 KB   15 ms    1    1   100%
  page-0104   developer_blog         11.9 KB   24 ms   11    9    82%
  page-0105   saas_landing           10.3 KB   27 ms    8    7    88%
  page-0106   business_dashboard     15.3 KB   39 ms   14   13    93%
  page-0107   banking                15.8 KB   30 ms   13   12    92%
  page-0108   insurance               8.5 KB    7 ms    2    2   100%
  page-0109   personal_finance_bl     9.5 KB   23 ms    4    4   100%
  page-0110   healthcare_info        11.3 KB   13 ms    9    8    89%
  page-0111   fitness                14.1 KB   26 ms   14   12    86%
  page-0112   sports_news             7.2 KB   15 ms    1    1   100%
  page-0113   gaming_community       10.1 KB    9 ms    6    4    67%
  page-0114   forum                   7.3 KB   19 ms    3    3   100%
  page-0115   event                   6.6 KB    5 ms    1    1   100%
  page-0116   conference             12.4 KB   21 ms   11   11   100%
  page-0117   charity                 9.9 KB   19 ms    5    5   100%
  page-0118   government_portal      11.0 KB   25 ms    7    6    86%
  page-0119   local_business          9.2 KB   19 ms    6    6   100%
  page-0120   portfolio              10.2 KB   17 ms    5    5   100%
  page-0121   podcast                13.5 KB   22 ms   11   10    91%
  page-0122   music                  11.9 KB   21 ms   10   10   100%
  page-0123   book_review             8.4 KB   13 ms    3    3   100%
  page-0124   magazine                8.0 KB   13 ms    2    2   100%
  page-0125   classifieds            10.7 KB   15 ms    3    2    67%
  page-0126   comparison              9.5 KB   12 ms    4    3    75%
  page-0127   news_publication        8.0 KB   21 ms    5    4    80%
  page-0128   blog                   12.2 KB   16 ms    3    3   100%
  page-0129   online_store           11.3 KB   39 ms    9    9   100%
  page-0130   product_review          7.4 KB   23 ms    2    2   100%
  page-0131   search_engine          11.1 KB   50 ms    3    3   100%
  page-0132   social_media_feed       9.1 KB   30 ms    6    6   100%
  page-0133   video_platform          9.7 KB   25 ms    4    4   100%
  page-0134   streaming_service      10.0 KB   22 ms    8    7    88%
  page-0135   recipe                  7.5 KB   21 ms    2    2   100%
  page-0136   travel_booking          8.9 KB   17 ms    4    4   100%
  page-0137   hotel                  11.9 KB   20 ms    8    8   100%
  page-0138   airline                11.0 KB   21 ms    6    6   100%
  page-0139   restaurant             10.0 KB   18 ms    3    3   100%
  page-0140   food_delivery           8.6 KB   20 ms    5    5   100%
  page-0141   real_estate             6.9 KB    9 ms    2    2   100%
  page-0142   job_board               9.6 KB   24 ms    5    5   100%
  page-0143   university             11.6 KB   18 ms   10   10   100%
  page-0144   online_course           7.8 KB    7 ms    3    2    67%
  page-0145   documentation          11.7 KB   12 ms    5    5   100%
  page-0146   developer_blog         11.7 KB   18 ms   10    9    90%
  page-0147   saas_landing           10.0 KB   24 ms    1    1   100%
  page-0148   business_dashboard      7.1 KB   32 ms    3    3   100%
  page-0149   banking                 7.1 KB   17 ms    2    2   100%
  page-0150   insurance               8.9 KB   22 ms    4    4   100%
  page-0151   personal_finance_bl     7.3 KB   31 ms    1    1   100%
  page-0152   healthcare_info         8.5 KB   21 ms    2    2   100%
  page-0153   fitness                 7.5 KB    9 ms    2    2   100%
  page-0154   sports_news            12.9 KB   30 ms   10    9    90%
  page-0155   gaming_community        9.7 KB   22 ms    4    4   100%
  page-0156   forum                  11.1 KB   20 ms    8    8   100%
  page-0157   event                   9.4 KB   24 ms    5    5   100%
  page-0158   conference              9.0 KB   17 ms    8    7    88%
  page-0159   charity                 9.3 KB   23 ms    4    4   100%
  page-0160   government_portal       8.4 KB   27 ms    4    4   100%
  page-0161   local_business          7.2 KB   21 ms    2    2   100%
  page-0162   portfolio              11.2 KB   27 ms    8    8   100%
  page-0163   podcast                 7.3 KB   23 ms    2    2   100%
  page-0164   music                   9.9 KB   21 ms    5    5   100%
  page-0165   book_review            10.8 KB   14 ms    8    7    88%
  page-0166   magazine                6.2 KB   19 ms    1    1   100%
  page-0167   classifieds            14.2 KB   33 ms   13   13   100%
  page-0168   comparison              8.2 KB   21 ms    3    3   100%
  page-0169   news_publication        6.7 KB   15 ms    1    0     0%
  page-0170   blog                   11.0 KB   18 ms    8    8   100%
  page-0171   online_store           14.0 KB   39 ms   11   10    91%
  page-0172   product_review          8.5 KB   24 ms    7    7   100%
  page-0173   search_engine           8.1 KB   17 ms    4    4   100%
  page-0174   social_media_feed      13.1 KB   28 ms    9    9   100%
  page-0175   video_platform         13.8 KB   41 ms    9    8    89%
  page-0176   streaming_service       9.1 KB   36 ms    5    5   100%
  page-0177   recipe                 16.4 KB   44 ms   13   10    77%
  page-0178   travel_booking          8.4 KB   18 ms    3    3   100%
  page-0179   hotel                   8.9 KB   19 ms    3    1    33%
  page-0180   airline                11.2 KB   29 ms    8    8   100%
  page-0181   restaurant             11.0 KB   54 ms    5    5   100%
  page-0182   food_delivery          10.5 KB   39 ms    7    7   100%
  page-0183   real_estate             7.4 KB   32 ms    2    2   100%
  page-0184   job_board               8.1 KB   22 ms    4    4   100%
  page-0185   university             11.4 KB   36 ms    4    4   100%
  page-0186   online_course           7.7 KB   27 ms    1    1   100%
  page-0187   documentation          11.7 KB   37 ms    9    9   100%
  page-0188   developer_blog         10.8 KB   43 ms    3    2    67%
  page-0189   saas_landing           15.5 KB   40 ms   10   10   100%
  page-0190   business_dashboard     12.4 KB   53 ms   12   12   100%
  page-0191   banking                 7.4 KB   16 ms    3    3   100%
  page-0192   insurance              13.0 KB   31 ms    6    6   100%
  page-0193   personal_finance_bl     7.7 KB   14 ms    2    2   100%
  page-0194   healthcare_info        12.6 KB   25 ms    7    6    86%
  page-0195   fitness                 8.9 KB   14 ms    5    5   100%
  page-0196   sports_news            10.8 KB   30 ms    8    7    88%
  page-0197   gaming_community       12.2 KB   28 ms   13   12    92%
  page-0198   forum                   8.0 KB   16 ms    5    3    60%
  page-0199   event                   6.9 KB   14 ms    1    1   100%
  page-0200   conference              6.2 KB    9 ms    1    1   100%
  page-0201   charity                12.9 KB   33 ms    4    4   100%
  page-0202   government_portal      12.2 KB   32 ms    9    9   100%
  page-0203   local_business          7.7 KB   16 ms    1    1   100%
  page-0204   portfolio              13.0 KB   28 ms    5    5   100%
  page-0205   podcast                 7.5 KB   14 ms    2    2   100%
  page-0206   music                  10.8 KB   27 ms    8    8   100%
  page-0207   book_review            15.2 KB   32 ms   12   12   100%
  page-0208   magazine               10.9 KB   33 ms    7    6    86%
  page-0209   classifieds             6.8 KB   11 ms    3    3   100%
  page-0210   comparison             10.4 KB   26 ms    8    5    62%
  page-0211   news_publication        8.4 KB   14 ms    6    6   100%
  page-0212   blog                   11.5 KB   14 ms    8    8   100%
  page-0213   online_store            7.5 KB   14 ms    3    3   100%
  page-0214   product_review          9.6 KB   16 ms    2    2   100%
  page-0215   search_engine          10.7 KB   10 ms    5    5   100%
  page-0216   social_media_feed      11.0 KB   14 ms    3    3   100%
  page-0217   video_platform         10.5 KB   16 ms    6    6   100%
  page-0218   streaming_service      11.6 KB   28 ms    5    5   100%
  page-0219   recipe                 14.7 KB   25 ms    9    7    78%
  page-0220   travel_booking          8.5 KB    6 ms    3    3   100%
  page-0221   hotel                   7.3 KB    9 ms    1    1   100%
  page-0222   airline                 9.6 KB    9 ms    5    5   100%
  page-0223   restaurant              7.5 KB   13 ms    2    2   100%
  page-0224   food_delivery          15.5 KB   15 ms    8    8   100%
  page-0225   real_estate            15.6 KB   28 ms   13   12    92%
  page-0226   job_board               9.8 KB   25 ms    9    9   100%
  page-0227   university              8.5 KB   17 ms    4    4   100%
  page-0228   online_course           8.7 KB   25 ms    4    4   100%
  page-0229   documentation          11.0 KB   35 ms   10    9    90%
  page-0230   developer_blog         10.8 KB   33 ms    3    3   100%
  page-0231   saas_landing           12.1 KB   32 ms    5    4    80%
  page-0232   business_dashboard      7.7 KB    9 ms    2    2   100%
  page-0233   banking                15.5 KB   23 ms   11   11   100%
  page-0234   insurance               8.4 KB   12 ms    4    3    75%
  page-0235   personal_finance_bl    13.1 KB   27 ms   13   11    85%
  page-0236   healthcare_info        10.3 KB   13 ms    2    2   100%
  page-0237   fitness                10.9 KB   37 ms    8    8   100%
  page-0238   sports_news            10.6 KB   26 ms    7    7   100%
  page-0239   gaming_community       10.0 KB   36 ms    7    7   100%
  page-0240   forum                   8.7 KB   28 ms    5    5   100%
  page-0241   event                   7.7 KB   21 ms    3    3   100%
  page-0242   conference              7.3 KB   15 ms    3    3   100%
  page-0243   charity                12.1 KB   48 ms   10    9    90%
  page-0244   government_portal      10.1 KB   33 ms    5    5   100%
  page-0245   local_business         12.4 KB   52 ms    5    5   100%
  page-0246   portfolio               9.3 KB   17 ms    7    7   100%
  page-0247   podcast                11.8 KB   31 ms    8    7    88%
  page-0248   music                  11.2 KB   36 ms   12   12   100%
  page-0249   book_review            11.3 KB   27 ms    6    6   100%
  page-0250   magazine               10.8 KB   39 ms    8    8   100%
  page-0251   classifieds            11.7 KB   14 ms    8    8   100%
  page-0252   comparison              8.7 KB   14 ms    2    2   100%
  page-0253   news_publication        6.6 KB    7 ms    1    1   100%
  page-0254   blog                   11.9 KB   12 ms    9    9   100%
  page-0255   online_store           10.6 KB   14 ms    8    8   100%
  page-0256   product_review         10.2 KB   14 ms    2    2   100%
  page-0257   search_engine          11.5 KB   12 ms    8    8   100%
  page-0258   social_media_feed       9.4 KB   23 ms    6    6   100%
  page-0259   video_platform         12.6 KB   15 ms    7    7   100%
  page-0260   streaming_service      11.4 KB   25 ms    8    6    75%
  page-0261   recipe                 11.9 KB   31 ms   11   10    91%
  page-0262   travel_booking         11.8 KB   33 ms    8    7    88%
  page-0263   hotel                   8.6 KB   17 ms    6    6   100%
  page-0264   airline                 9.4 KB   14 ms    6    5    83%
  page-0265   restaurant              6.5 KB   10 ms    1    1   100%
  page-0266   food_delivery          13.5 KB   21 ms   13   11    85%
  page-0267   real_estate             9.1 KB   13 ms    2    2   100%
  page-0268   job_board              11.1 KB   25 ms    7    7   100%
  page-0269   university             14.7 KB   16 ms    9    9   100%
  page-0270   online_course          16.1 KB   21 ms    9    6    67%
  page-0271   documentation          14.3 KB   45 ms   14   14   100%
  page-0272   developer_blog         13.9 KB   16 ms   12   12   100%
  page-0273   saas_landing           13.5 KB   27 ms   13   13   100%
  page-0274   business_dashboard     13.7 KB   23 ms   14   13    93%
  page-0275   banking                 7.8 KB   21 ms    5    4    80%
  page-0276   insurance               8.7 KB    9 ms    4    2    50%
  page-0277   personal_finance_bl    13.2 KB   31 ms   13   13   100%
  page-0278   healthcare_info        10.6 KB   17 ms    8    7    88%
  page-0279   fitness                10.5 KB   20 ms    7    6    86%
  page-0280   sports_news            10.7 KB   23 ms    6    6   100%
  page-0281   gaming_community       11.4 KB   32 ms    4    3    75%
  page-0282   forum                   7.3 KB   29 ms    2    2   100%
  page-0283   event                  13.2 KB   14 ms    7    7   100%
  page-0284   conference             12.8 KB   31 ms   13   11    85%
  page-0285   charity                 8.2 KB   13 ms    2    2   100%
  page-0286   government_portal       7.7 KB   12 ms    5    4    80%
  page-0287   local_business         11.2 KB   32 ms    4    4   100%
  page-0288   portfolio               6.8 KB   22 ms    1    1   100%
  page-0289   podcast                 9.1 KB   24 ms    4    4   100%
  page-0290   music                   8.6 KB   19 ms    4    4   100%
  page-0291   book_review            10.5 KB   31 ms    7    6    86%
  page-0292   magazine               11.0 KB   27 ms    5    4    80%
  page-0293   classifieds            11.9 KB   31 ms    5    4    80%
  page-0294   comparison             10.8 KB   31 ms    6    6   100%
  page-0295   news_publication        9.4 KB   24 ms    6    6   100%
  page-0296   blog                    9.2 KB   27 ms    4    4   100%
  page-0297   online_store           11.5 KB   26 ms    8    8   100%
  page-0298   product_review          8.4 KB   20 ms    3    3   100%
  page-0299   search_engine          12.2 KB   16 ms   10    9    90%
  page-0300   social_media_feed       5.9 KB    8 ms    1    1   100%


┌──────────────────────────────────────────────────────────────────────────────┐
│ 7 · REPRODUCE                                                                │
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
