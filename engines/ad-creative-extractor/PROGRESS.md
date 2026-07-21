# PROGRESS.md — Ad Creative Extractor

> **This is the single mutable file for project state.** Update it at the end of every ticket.
> The static spec (decisions, contracts, principles, execution plan) lives in the master roadmap:
> `docs/project-plan/Ad_Creative_Extractor_Roadmap.md`

---

## Current state

- **Status:** **Milestone F complete.** 10.1 (orchestrator + acceptance), 10.2 (browser demo), 10.3 (perf budgets) all shipped. MVP feature-complete.
- **Measured detection accuracy: 71.7%** (1235/1722 instances across 300 corpus pages), precision 95.3%, zero false positives on declared distractors. Was 33.6%/83.1% before Milestone G. Run `npm run corpus:scan`; report in `test/corpus/results.md`. This is the first time the corpus has been pointed at the extractor.
- **Next: the 90% target needs work beyond the original Milestone G plan.** 12.0-12.4 are all done and land at 71.7%. The remaining residue is structural rather than lexical — see the Milestone G section. 11.1, 11.2 and 12.5 remain open.

---

## Open blockers / notes

- ~~**Sponsored-card calibration (from 10.1)**~~ — **resolved.** `expected.json` was recalibrated from the unreachable 0.91 to the honest 0.80 (the aria-label credited twice was the cause), and 12.4's `promotional_language` subsequently lifted the card to 1.00 on its own merits. Closes 11.3.
- **Detection is effectively a single-signal system (from the corpus baseline).** Across 300 pages, `explicit_disclosure_label` fires on **100% of detected instances and 0% of missed ones** — a perfect separator. The cause is arithmetic: at +0.45 it is the only signal that clears the 0.40 threshold alone, and the combinations that actually occur top out at **0.35** (`ad_attr_tokens` 0.20 + `cta_density` 0.15). Four signals never fire at all over the whole corpus: `sticky_placement` and `standard_ad_dimensions` (happy-dom has no layout engine), `cross_origin_iframe`, and `late_mutation` (registered and weighted but never computed — see 11.2). Addressed by Milestone G.
- **Vocabulary is the binding constraint, not the scoring model.** The detector knows three disclosure keywords (`sponsored`, `advertisement`, `promoted`); the corpus uses **50 distinct disclosure strings**, of which **1170 / 1633 instances** carry wording the detector cannot see — `Ad` (194), `Paid partnership` (85), `Subscribe` (56), `Special offer` (55), `Paid content` (51), `We may earn a commission` (21). These are real-world forms, not corpus artefacts: `Paid partnership` is Instagram's exact label and `We may earn a commission` is standard FTC affiliate wording.
- **Precision risk on 12.1 — do not ship it alone.** All **83** spurious detections in the baseline share one cause: `checkNearbyDisclosure` reads sibling text and fires if it contains a keyword, guarded only by `isLabelLike` (≤80 chars). A *compact ad* is also under 80 chars, so an ad's innocent neighbour inherits +0.45 and crosses the threshold by itself. 17 of the 83 are `<script>` elements. Every keyword added in 12.1 becomes a new way for this to misfire, so unfixed it could push false positives past 300. Fixtures pinning the behaviour are in `test/fixtures/disclosure/`. The parent-`aria-label` path has **no length guard at all**.
- **Do not over-fit Milestone G to the corpus.** The 50 disclosure strings come from `content.py`'s `DISCLOSURES_*` pools — a fixed synthetic vocabulary. Copying all 50 into the detector would score ~100% here and prove nothing about real pages. Justify the vocabulary from real-world disclosure convention (FTC guidance, platform labels) and use the corpus as *verification*, not as the source.
- D1–D6 are locked. Record any new blocker or proposed deviation here *before* acting on it.

---

## Ticket checklist

`[x]` done · `[~]` in progress · `[ ]` not started

**Milestone A — Walking skeleton**
- [x] 0.1 Toolchain & CI scaffold
- [x] 0.2 Browser test harness (happy-dom)
- [x] 0.3 Golden fixture (news-page.html + expected.json)
- [x] 1.1 Core type contracts
- [x] 1.2 Util: ids, clock, hashing
- [x] 1.3 Config schema & defaults
- [x] 1.5 Stub pipeline end-to-end

**Milestone B — Scoring brain (pure, no DOM)**
- [x] 2.1 Signal registry
- [x] 2.2 Ad-likelihood scorer
- [x] 2.3 Explainable breakdown

**Milestone C — Seeing the page (DOM)**
- [x] 3.1 Disclosure/label features
- [x] 3.2 Attribute & frame features
- [x] 3.3 CTA & promotional-language features
- [x] 3.4 Geometry features
- [x] 3.5 Feature aggregator
- [x] 4.1 PageObserver
- [x] 4.2 CandidateDetector
- [x] 4.3 Backpressure & debounce
- [x] 5.1 Boundary analysis & grouping
- [x] 5.2 Dedup & stability

**Milestone D — Capturing the creative**
- [x] 6.1 AccessModeResolver
- [x] 7.1 Extractor scaffold + dispatch
- [x] 7.2 DOM-accessible extractor
- [x] 7.3 Cross-origin iframe extractor
- [x] 7.4 RegionCaptureService
- [x] 7.5 Remaining mode extractors
- [x] 7.6 extractionNotes audit trail

**Milestone E — Trust & operability**
- [x] 8.1 Snapshot store + TTL
- [x] 8.2 Content-hash cache
- [x] 8.3 Privacy invariants
- [x] 9.1 Counters
- [x] 9.2 Detected/extracted events

**Milestone F — Make it real**
- [x] 10.1 Full pipeline acceptance (golden fixture passes)
- [x] 10.2 Browser demo harness
- [x] 10.3 Performance budget tests

**Milestone — Hardening (post-MVP)**
- [ ] 11.1 Mobile extractor contract
- [ ] 11.2 Config-exposed signal weights
- [x] 11.3 Reconciliation pass (resolved by the golden-fixture recalibration)

**Milestone G — Detection recall (target: >90% corpus accuracy)**

Measured baseline **33.6%** (578/1722 instances over 300 corpus pages). Ordered by
leverage; run `npm run corpus:scan` after each and commit the updated `results.md`.

- [x] 12.0 Disclosure-proximity precision fix — spurious 83 -> 0, precision 83.1% -> 95.5%
- [x] 12.1 Expand the disclosure vocabulary — accuracy 26.9% -> **56.3%**
- [x] 12.2 Tier disclosure strength — accuracy 66.3% -> **68.1%**
- [x] 12.3 Close the 0.35 threshold gap — accuracy 68.1% -> **71.7%**
- [x] 12.4 `promotional_language` signal — accuracy 56.3% -> **66.3%**
- [ ] 12.5 Geometry validation in a real browser (Playwright)

---

## Golden acceptance target

`test/fixtures/news-page.html` + `expected.json` — the layer is "done" when ticket 10.1 makes this pass:

| Surface | adLikelihood | Decision | Access mode | Snapshot type |
|---|--:|---|---|---|
| Sidebar iframe ad | 0.93 | extract | `cross_origin_iframe_metadata_only` | `iframe_region` |
| Sponsored native card | 1.00 | extract | `dom_subtree_accessible` | `dom_text_and_image` |
| Sticky bottom promo | 0.70 | extract | `dom_subtree_accessible` | `dom_text_and_image` |
| Editorial recommendation | 0.00 | ignore | `dom_subtree_accessible` | — |

Do **not** weaken the fixture to make code pass — fix the code.

These figures were corrected in Milestone G. Three of the four originally stated
values were never achievable and every assertion passed anyway, because the tests
check the likelihood *band* rather than the number. Sticky-promo's stated 0.68
included a "late-mutation hint (+0.08)" from a signal that is registered but never
computed; its real score was 0.45. Sponsored-card's 0.91 double-counted an
aria-label already credited as the disclosure signal; its real score was 0.80.
Editorial's 0.22 implied a positive signal that does not fire. 12.4 then moved
sticky-promo to 0.70 and sponsored-card to 1.00 legitimately, by adding
`promotional_language`.

---

## Milestone G — Detection recall

Baseline **33.6%** (578/1722). Where the 1192 missed instances sit today:

| score band | count | share | meaning |
|---|--:|--:|---|
| exactly 0.00 | 326 | 27.3% | no signal fires at all |
| 0.15 – 0.25 | 632 | 53.0% | one signal only |
| 0.25 – 0.35 | 44 | 3.7% | |
| **0.35 – 0.40** | **190** | **15.9%** | `ad_attr + cta`, just short |

Simulated headroom: **905 of 1192** missed instances (75.9%) already contain their
annotated disclosure string in their own DOM text, and **all 905** cross 0.40 once
the vocabulary recognises it. The remaining 287 have no usable disclosure; 104 of
those fire nothing at all.

**12.0 — Disclosure-proximity precision fix.** Sibling proximity must distinguish a
disclosure *label* from a compact *advertisement*. Length is a proxy for the wrong
thing. Candidate approach: require the sibling to be label-shaped (inline element,
no interactive descendants, no own ad attributes) rather than merely short; exclude
non-rendered elements (`script`, `style`, `template`, `link`, `meta`) from
candidacy outright; apply a guard to the parent-`aria-label` path, which has none.
Target: 83 spurious → near zero, precision 83.1% → ~96%, recall unchanged.
Fixtures already written: `test/fixtures/disclosure/` (8 cases, G1–G8).

**12.1 — Expand the disclosure vocabulary.** The single highest-leverage change.
`matchesDisclosure` must move from `includes()` to word-boundary regex: `Ad` is 194
instances but a substring match hits "re**ad**", "down**load**", "he**ad**line".
Projected **33.6% → 83.3%**.

**12.2 — Tier disclosure strength.** `Sponsored` is unambiguous; `Featured`,
`Recommended`, `Subscribe` are weak and common in non-promotional UI. A flat +0.45
for `Subscribe` would wreck precision. Suggest ~0.45 for explicit legal/paid
disclosure and ~0.25 for commercial-intent phrasing, so weak terms need
corroboration from `ad_attr_tokens` or `cta_density` to cross.

**12.3 — Close the 0.35 gap.** 190 instances sit at exactly `ad_attr + cta = 0.35`.
Two independent commercial signals landing 0.05 short is weight miscalibration, not
a detection limit. Nudge a weight or add a small co-occurrence bonus; converts all
190. Do this via 11.2 (config-exposed weights) so it is tunable, not hardcoded.
Projected **~88%**.

**12.4 — `promotional_language` signal.** The ~287 no-disclosure residue is
dominated by `discount_offer` (48), `social_proof_promotion` (43),
`limited_time_offer` (32), `countdown_promotion`, `price_anchor_promotion` — all
detectable from price-anchoring, scarcity and urgency phrasing. This is the same
signal 11.3 proposes for the sponsored-card calibration, so the two should be
designed together. Projected **90%+**.

**12.5 — Geometry in a real browser.** `sticky_placement` and
`standard_ad_dimensions` cannot fire under happy-dom and are unvalidated. Needs a
Playwright run over a corpus subset; the corpus README already flags geometry as
separately-checkable.

---

## Session log (newest first)

- **2026-07-20** — **Milestone G opened: detection recall.** First corpus-vs-extractor measurement (`npm run corpus:scan`, 300 pages, ~20 ms/page): **33.6% accuracy** (578/1722), 83.1% precision, **0** false positives on declared distractors, 11 of 97 types never detected once. Detection is effectively single-signal — `explicit_disclosure_label` fires on 100% of found and 0% of missed — because at +0.45 it is the only signal clearing 0.40 alone, while `ad_attr + cta` tops out at 0.35. Root cause is vocabulary: 3 known keywords vs 50 in the corpus, leaving 1170/1633 instances with unrecognised wording. Simulated fix: 905 of 1192 misses already carry their disclosure in their own DOM text and all 905 cross once recognised → **projected 83.3%** from 12.1 alone. All 83 spurious detections trace to one bug — sibling proximity cannot tell a compact ad from a disclosure label — so 12.0 must land before or with 12.1. Corpus grew 220→300 pages and 90→97 types (non-DOM surfaces: srcdoc/same-origin/nested frames, canvas, video, shadow DOM, image-only). New test surfaces: `test/fixtures/access-modes/` (14 cases) and `test/fixtures/disclosure/` (8 cases), both using the `target`/`documents gap:` convention where fixing a defect deliberately fails the test. 438/438 tests green.
- **2026-06-26** — **Milestone F complete.** Ticket 10.3 shipped. Performance budget tests (`test/perf/perf-budget.test.ts`): busy ~100-node page scan < 300ms, large ~250-node page < 600ms (generous CI-safe ceilings; observed local runtime well under), backpressure cap bounds extraction under a 60-ad flood (cap 10 → ≤10 extracted), and unchanged-page re-scan does no extraction work. 363/363 tests green. MVP feature-complete.
- **2026-06-26** — Ticket 10.2 shipped. Browser demo harness under `demo/` (Vite, `npm run demo`). Loads the golden fixture, runs `AegisDetectionOrchestrator`, draws likelihood-banded overlays over extracted surfaces, lists each in a side panel (access mode + notes), and exposes an `adLikelihoodThreshold` slider to show broad-recall vs high-precision live. `vite.demo.config.ts` serves `demo/` with fs access to engine source; `demo:build` bundles for a browser-free compile check (48 modules, clean). Demo excluded from `tsconfig`/vitest so `npm run check` is unaffected (359/359). Vite added as explicit devDependency. **Needs a manual browser smoke test.**
- **2026-06-26** — Ticket 10.1 shipped. `AegisDetectionOrchestrator` (the single public entry) wires `CandidateDetector` → `CreativeDetectionPipeline`; `scan()` does a one-shot body scan and resolves once all extractions settle. Golden-fixture acceptance test: per-surface (sidebar → cross-origin iframe_region high-confidence, sponsored → dom_text_and_image confident extract, sticky → possible band, editorial → unlikely/ignored) + end-to-end (broad-recall 0.40 extracts 3 surfaces, high-precision 0.70 extracts 2, editorial never extracts). Real cross-origin iframe src restored with happy-dom iframe loading disabled to avoid network. Sponsored-card scores 0.80 not 0.91 — asserted by decision, calibration noted for 11.3. 359/359 tests green.
- **2026-06-24** — **Milestone E complete.** Ticket 9.2 shipped. `DetectedEvent` + `ExtractedEvent` + `CreativeEventListener` types; pipeline fires `onDetected` at threshold gate and `onExtracted` after consumer call; privacy guard test asserts both event shapes contain only the allowed keys with no raw DOM content, no link URLs, no image bytes. 346/346 tests green.
- **2026-06-24** — Tickets 8.1, 8.2, 8.3 shipped; 9.1 closed (already complete). `SnapshotStore` (put/get/evict with TTL), `ContentHashCache` (debounce window, `dedupeWindowMs` config field), privacy invariant test (all 6 access modes assert `containsRawDom: false`, `containsScreenshot: false`, `visualCapture: undefined` under default config). 331/331 tests green.
- **2026-06-23** — **Milestone D complete.** Ticket 7.6 shipped. `EXTRACTION_NOTES` typed const + `EXTRACTION_NOTE_SET` vocabulary; audit test (308/308 green) asserts: (a) every note emitted by any extractor across all 6 access modes is in the vocabulary, (b) extractors that record a limitation emit at least one note, (c) the set mirrors the array. Fixed: `dom_text_and_image` correctly has no notes on success (no limitation to report).
- **2026-06-23** — Ticket 7.5 shipped. Four remaining mode extractors: `MetadataAndBoundsExtractor` (`metadata_only` + `dom_not_accessible`), `ShadowHostExtractor` (`metadata_only` + `shadow_dom_boundary`/`dom_not_accessible`), `CanvasRegionExtractor` (`canvas_region` + `canvas_pixel_data_inaccessible`), `VideoContainerExtractor` (`video_container` + captures video src/poster attrs + `video_stream_inaccessible`). All wired into dispatcher. 305/305 tests green.
- **2026-06-23** — Ticket 7.4 shipped. `ScreenshotProvider` injectable interface (`capture(bounds) → VisualCapture`). `RegionCaptureService`: no-op when `captureScreenshot: false` (notes `capture_disabled`), blocks cross-origin regardless of flag (notes `capture_unavailable_cross_origin`), delegates to provider when enabled and same-origin, handles missing provider (`capture_no_provider`) and provider failure (`capture_failed`). 285/285 tests green.
- **2026-06-23** — Ticket 7.3 shipped. `CrossOriginIframeExtractor`: iframe src from `candidate.source.frameOriginHint` (stamped at detection time, survives about:blank test replacement), nearby label from `aria-label` on iframe then parent, D1 notes (`cross_origin_iframe`, `dom_not_accessible`, `capture_unavailable_cross_origin`), snapshotType `iframe_region`. Detector updated to stamp `frameOriginHint` on iframe candidates. Golden: sidebar-iframe fixture assertions pass. 274/274 tests green.
- **2026-06-23** — Ticket 7.2 shipped. `extractDomText` (whitespace-collapsed, 2000-char cap), `extractLinkUrls` (anchor hrefs, filters fragments/javascript:), `extractImageRefs` (img srcs, filters data: URIs), assembled into `DomSubtreeExtractor`. `CandidateCallback` now passes element alongside candidate so extractors can read the DOM. `extract()` and `CreativeDetectionPipeline.process()` updated to thread element through. Golden: sponsored-card fixture produces `dom_text_and_image` snapshot with correct domText, linkUrls, imageRefs. 259/259 tests green.
- **2026-06-23** — Tickets 6.1 and 7.1 shipped. `resolveAccessMode(candidate) → AccessMode`: 6-branch pure function (iframe+cross-origin, same-origin iframe, canvas, video, shadow-host, metadata fallback). `extract(candidate)`: switch-on-accessMode dispatcher wired into `CreativeDetectionPipeline`, replacing `extractStub`; all branches stub to `metadata_only` pending 7.2–7.5. 223/223 tests green.
- **2026-06-23** — Ticket 5.2 shipped. **Milestone C complete.** Content-hash dedup: `elementFingerprint` (FNV-1a hash of `tagName|id|textContent[:200]`) tracked in `seenHashes` per detector instance, persisting across `stop()`/`start()` cycles. `reset()` clears both dedup store and emitted-count cap. Updated backpressure test to use distinct ad content per session (real-world replacement scenario). 205/205 tests green.
- **2026-06-23** — Ticket 5.1 shipped. `groupCandidates(ScoredElement[]) → AdCandidate[]`: classifies candidates as anchor (attribute-based signals) vs text-only (textContent-derived), discards text-only false-positive ancestors, merges anchors sharing a DOM lineage (keeps highest scorer), integrated into CandidateDetector batch processing. Fixed bidirectional lineage check bug. 200/200 tests green.
- **2026-06-23** — Tickets 4.1–4.3 shipped. PageObserver (initial scan + MutationObserver batching, debounce, maxBatchSize), CandidateDetector (extractFeatures → score → AdCandidate emission, threshold gate, dom_subtree_accessible vs cross_origin_iframe_metadata_only access mode), backpressure (maxCandidatesPerView hard cap, deferBelowScore deferral under load, 200-node flood test). Also fixed pre-existing network noise in browser-env.test.ts (about:blank pattern). 181/181 tests green.
- **2026-06-22** — Ticket 3.5 shipped. `extractFeatures(node) → FeatureSet` composing all four extractors. Scoring checkpoint: sticky-promo [0.40–0.69] ✓, editorial-recommendations [0.00–0.39] ✓, sidebar-iframe [0.90–1.0] ✓ (constructed cross-origin element), sponsored-card ≥0.75 ✓ (full 0.90+ range deferred to ticket 10.1 in real browser). 161/161 tests green.
- **2026-06-22** — Ticket 3.4 shipped. `extractGeometryFeatures` — bounds (getBoundingClientRect + HTML attr fallback), standardAdSize (14 IAB sizes), sticky (inline + computed style), editorialMarker (data-editorial, class tokens, ancestor walk), navOrHeader (tag name, role, ancestor walk). 142/142 tests green.
- **2026-06-22** — Ticket 3.3 shipped. `extractPromotionalFeatures` — CTA density (saturates at 1.0 on first match) + recommendation-widget language. 113/113 tests green.
- **2026-06-22** — Tickets 3.1 + 3.2 shipped. `extractDisclosureFeatures` (explicit text, aria-label, nearby sibling/parent — with 80-char length guard to avoid false positives from large page sections). `extractAttributeFeatures` (ad-like class/data-attr tokens, isIframe, crossOriginHint). 104/104 tests green.
- **2026-06-22** — Tickets 2.2 + 2.3 shipped. **Milestone B complete.** `score()` + `scoreWithBreakdown()` (returns `CandidateSignal[]` with signed contributions and human-readable explanations). 84/84 tests green.
- **2026-06-22** — Ticket 2.1 shipped. `SignalDefinition`/`SignalKind` types + `SIGNAL_REGISTRY` (10 signals, 8 positive, 2 negative) with documented §6 weights. Snapshot-locked. 67/67 tests green.
- **2026-06-22** — Ticket 1.5 shipped. **Milestone A complete.** `MetricsReporter` (named counters), `extractStub` (metadata_only snapshot with privacy defaults), `CreativeDetectionPipeline` (threshold gate → stub extractor → consumer → metrics). 63/63 tests green across 10 test files. Branch ready to merge to main.
- **2026-06-18** — Ticket 1.3 shipped. Config schema in `src/config/`: `DetectionConfig` (`adLikelihoodThreshold: 0.40`), `CreativeExtractionConfig` (`captureScreenshot: false`), `DeepPartial<T>` helper. `resolveConfig` deep-merges partials over defaults and throws `RangeError`/`TypeError` on invalid values. 43/43 tests green.
- **2026-06-17** — Ticket 1.2 shipped. Three pure util functions: `newEphemeralId` (`eph_` + `crypto.randomUUID()`), `nowEpochMs` (`Date.now()` wrapper), `contentHash` (synchronous FNV-1a, 8-char hex). All exported via `src/util/index.ts` barrel. 34/34 tests green.
- **2026-06-17** — Ticket 1.1 shipped. All 10 contract types locked in `src/contracts/`: `AccessMode`, `SnapshotType` (with runtime arrays `ACCESS_MODES`/`SNAPSHOT_TYPES`), `Bounds`, `CoordinateSpace`, `CandidateSignal`, `AdCandidate`, `SnapshotPrivacy`, `VisualCapture`, `CreativeSnapshot`, `CreativeSnapshotConsumer`. Fixture test updated to import from contracts instead of inline literals. 22/22 tests green.
- **2026-06-17** — Ticket 0.3 shipped. Golden fixture committed: `news-page.html` (4 surfaces — sidebar iframe, sponsored card, sticky promo, editorial block) + `expected.json` (likelihood bands, decisions, access modes, snapshot types) + 13-assertion loader test. Notable: iframe src replaced with `about:blank` in DOM setup to prevent happy-dom from making real network requests; src validated against raw HTML string instead. 22/22 tests green.
- **2026-06-17** — Ticket 0.2 shipped. Added `happy-dom` as the browser test environment. Vitest config updated to use it globally and to pick up both `src/**/*.test.ts` and `test/**/*.test.ts`. Sample DOM test verifies mounting HTML, querying elements, reading text, and detecting iframes. 9/9 tests green.
- **2026-06-17** — Ticket 0.1 shipped. Toolchain fully wired: TypeScript strict (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`), tsup (ESM+CJS+`.d.ts`), Vitest, pre-commit hook, GitHub Actions CI. `clamp()` util + 5 tests green. Notable: `composite: true` removed from tsconfig — incompatible with tsup's DTS builder; not needed since we use tsup, not `tsc --build`.
