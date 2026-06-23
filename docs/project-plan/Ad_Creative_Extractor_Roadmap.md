# AD CREATIVE EXTRACTION — MASTER ROADMAP & CONTEXT

> **This is the single source of truth for the project.** It is written so that *any* LLM or engineer can open it cold and know what the project is, why it exists, the rules in force, the exact contracts to build against, how to work, what has shipped, and what to do next. Read it top to bottom before writing any code.
>
> **How to use this file**
> 1. Read §1–§7 once to load the full context (what/why/architecture/decisions/contracts/principles/conventions).
> 2. Each work session: read §9 (Current State) to find the **next ticket**, then its entry in §10 (Execution Plan).
> 3. Do **one ticket** (or one sub-step), keep changes small, test, commit, then update §9.
> 4. The durable context lives in this file + the git history. Nothing depends on conversation memory; a fresh session reconstructs everything from here.

---

## Table of Contents

1. [What this project is](#1-what-this-project-is)
2. [Why it exists](#2-why-it-exists)
3. [Where this layer fits](#3-where-this-layer-fits)
4. [Architecture](#4-architecture)
5. [Locked decisions (D1–D6)](#5-locked-decisions-d1d6)
6. [Data contracts — the canonical vocabulary](#6-data-contracts--the-canonical-vocabulary)
7. [Engineering principles](#7-engineering-principles)
8. [Working agreement (how to build this)](#8-working-agreement-how-to-build-this)
9. [Current state & progress tracker](#9-current-state--progress-tracker)
10. [Execution plan — phases & tickets](#10-execution-plan--phases--tickets)
11. [Dependency graph & critical path](#11-dependency-graph--critical-path)
12. [Repository layout](#12-repository-layout)
13. [Glossary](#13-glossary)

---

## 1. What this project is

`ad-creative-extraction` is the **front layer** of AEGIS CORE. It runs inside a live web page, finds advertising/promotional surfaces, and normalizes each one into a stable, privacy-aware **`CreativeSnapshot`** artifact that a downstream consumer can analyze.

**Scope is deliberately narrow: detection + extraction only.**

- **Detection** discovers likely ad surfaces and emits structured `AdCandidate` records (where it is, why it looks ad-like, how confident, what browser access mode applies).
- **Extraction** turns candidates that clear a threshold into `CreativeSnapshot` artifacts (geometry, accessible text, link metadata, local visual references, access-mode details, and notes on what was/wasn't captured).

**Out of scope (downstream, separate efforts):** scoring whether an ad is *harmful*, mapping risk to policy actions, and enforcing those actions. This layer is consumer-agnostic — it hands a `CreativeSnapshot` to a `CreativeSnapshotConsumer` and knows nothing about who consumes it.

The guiding principle of the whole layer: **capture enough to understand the creative, but no more than the creative requires.**

---

## 2. Why it exists

Large platforms moderate advertising aggressively, but only *inside their own gardens*. The moment a user is on an independent website or a third-party-monetized app, that protection disappears. Harmful, deceptive, and AI-generated ads reach people through independent sites, embedded ad-network SDKs, recommendation widgets, sponsored placements, and other third-party surfaces stitched into pages at runtime.

Closing that gap requires first being able to **reliably isolate the creative**. Every downstream goal — brand safety, scam detection, ad transparency, compliance, QA, research datasets — depends on the same prerequisite: a clean, accurate, trustworthy representation of the ad. Detection quality bounds the accuracy of everything after it:

- **Missed detection** → nothing to analyze; a harmful ad passes.
- **Over-selection** → surrounding page noise confuses downstream models.
- **Under-selection** → truncated creative; missing context.
- **Unstable extraction** → breaks replay, debugging, and model reliability.

This layer is therefore foundational infrastructure, intentionally reusable across many consumers, not coupled to any one of them.

---

## 3. Where this layer fits

In the larger AEGIS pipeline, ad content flows: **SDK init → Ad Creative Extraction (this layer) → Risk Scoring → Policy-Aware Engine → Metrics/Audit → optional Monitoring.** This repo builds only the second box and stops at the boundary where it hands a `CreativeSnapshot` to whatever comes next.

```text
ad content
   │
   ▼
[ Ad Creative Extraction ]  ← THIS REPO
   │  emits CreativeSnapshot
   ▼
[ CreativeSnapshotConsumer ]  ← anyone: risk scoring, transparency, QA, research
```

The only seam between this layer and the outside world is the `CreativeSnapshotConsumer` interface (see §6). There must be **no import** from any scoring/policy/AEGIS-specific package in this repo.

---

## 4. Architecture

The layer is an event-driven pipeline that observes the page, discovers candidate surfaces, groups and scores them, resolves browser access constraints, extracts the best available representation, and emits a structured snapshot.

```text
 Live page (DOM · CSSOM · iframes · Shadow DOM · canvas · video)
        │
        ▼
 [Observers]  Mutation / Intersection / Resize / scroll  → batched candidate queue
        │
        ▼
 [Candidate discovery]  reason from many weak signals
        │
        ▼
 [Grouping & dedup]  collapse a creative's many nodes into one candidate
        │
        ▼
 [Ad-likelihood scoring]  clamp(Σ positive − Σ negative) ∈ [0,1]
        │
   score ≥ adLikelihoodThreshold ?  ── no ──▶ drop / debug metric
        │ yes
        ▼
 [Access-mode resolution]  assign one of 6 modes BEFORE extracting
        │
        ▼
 [Extraction]  access-mode dispatch → CreativeSnapshot
        │
        ▼
 [Storage / replay]  ephemeral IDs · session cache · TTL · content-hash dedup
        │
        ▼
 CreativeSnapshot ──▶ CreativeSnapshotConsumer
```

**Components (target end-state).** Each has one responsibility and communicates through typed contracts:

| Component | Responsibility |
|---|---|
| `PageObserver` | Wrap Mutation/Intersection/Resize + scroll into one batched candidate-event stream. |
| `CandidateDetector` | Initial scan + observer-driven discovery → raw candidate nodes. |
| `CandidateNormalizer` | Grouping + dedup/stability → one `AdCandidate` per creative. |
| `CandidateScorer` | Ad-likelihood scoring from features; produces explainable `CandidateSignal[]`. |
| `AccessModeResolver` | Assign one of the six access modes before extraction. |
| `CreativeExtractor` | Dispatch on access mode → produce a `CreativeSnapshot`. |
| `RegionCaptureService` | Visual crop (privacy-gated; cross-origin = unavailable, see D1). |
| `SnapshotStore` | Session-local store with ephemeral IDs, TTL eviction, content-hash cache. |
| `MetricsReporter` | Privacy-safe counters + detected/extracted events. |
| `CreativeDetectionPipeline` | Orchestrator wiring all of the above; the only public entry. |

**Web vs mobile.** On the web, detection uses live DOM/visibility observers. On mobile (Android/iOS) there is no DOM: the host supplies candidates directly and only the *extraction* half applies, producing the same `CreativeSnapshot` shape. The mobile handoff is a later, currently under-specified ticket (11.1).

---

## 5. Locked decisions (D1–D6)

These are settled. **Do not relitigate them.** If a ticket appears to require changing one, stop and record the conflict in §9 (Open notes) before diverging.

| # | Decision | Consequence for implementation |
|---|---|---|
| **D1** | **In-page SDK** (not a browser extension). | You **cannot** read the pixels of a cross-origin iframe — `canvas`/`html2canvas` taint rules forbid it. Cross-origin iframe ads yield **metadata + bounds only**; visual capture of cross-origin frames is **recorded as unavailable, never faked** (e.g. an `extractionNote` of `capture_unavailable_cross_origin`). |
| **D2** | **Consumer-agnostic** package. | No imports from any scoring/policy/AEGIS package. The only downstream seam is `CreativeSnapshotConsumer`. Package name: `ad-creative-extraction`. |
| **D3** | Canonical metrics component is **`MetricsReporter`** (not `MetricsStore`). | Use this name everywhere. |
| **D4** | **Thresholds are config-driven** (`detection.adLikelihoodThreshold`, default `0.40`). | No magic numbers in pipeline code; read from config. |
| **D5** | **Six canonical `accessMode` values and six `snapshotType` values**, exactly as in §6. | Do not invent variants or aliases. |
| **D6** | **No visual-capture library bundled.** `captureScreenshot` defaults `false`. | `RegionCaptureService` takes an *injected* capture provider and **no-ops by default**, keeping runtime dependencies at zero and the privacy default on. |

---

## 6. Data contracts — the canonical vocabulary

These TypeScript interfaces are the stable vocabulary every stage codes against. Detection emits `AdCandidate`; extraction emits `CreativeSnapshot`; the downstream consumer implements `CreativeSnapshotConsumer`. **Treat these as canonical** — changing them ripples through the whole layer, so change only via a ticket that explicitly says so.

```ts
/** The six browser access modes a candidate can be captured under. */
type AccessMode =
  | "dom_subtree_accessible"
  | "cross_origin_iframe_metadata_only"
  | "shadow_host_only"
  | "canvas_region_only"
  | "video_container_only"
  | "metadata_and_bounds_only";

/** The six canonical snapshot shapes extraction can produce. */
type SnapshotType =
  | "dom_text_and_image"
  | "image_only"
  | "iframe_region"
  | "canvas_region"
  | "video_container"
  | "metadata_only";

interface Bounds { x: number; y: number; width: number; height: number; }
type CoordinateSpace = "viewport" | "page";

/** One explainability record: a signal that contributed to the ad-likelihood score. */
interface CandidateSignal {
  name: string;          // e.g. "explicit_disclosure_label"
  value: number;         // raw signal value
  weight: number;        // configured weight
  contribution: number;  // value * weight, after clamping
  explanation: string;   // human-readable note
}

/** A likely advertising/promotional surface found on a page. */
interface AdCandidate {
  candidateId: string;
  adLikelihood: number;          // 0.0 (not an ad) → 1.0 (very likely a creative)
  accessMode: AccessMode;
  bounds: Bounds;
  coordinateSpace: CoordinateSpace;
  signals: CandidateSignal[];    // why it looked ad-like
  source: {
    tagName?: string;
    nodeRole?: string;
    frameOriginHint?: string;
    discoveredAtEpochMs: number;
  };
}

interface SnapshotPrivacy {
  localOnly: boolean;
  containsRawDom: boolean;
  containsScreenshot: boolean;
  ttlEpochMs?: number;           // eviction time; omit for session-lifetime
}

interface VisualCapture {
  localRef: string;              // local:// reference; never raw bytes; never uploaded by default
  width: number;
  height: number;
  format: "png" | "jpeg" | "webp";
}

/** The normalized extraction output. Honest about what was and wasn't captured. */
interface CreativeSnapshot {
  candidateId: string;
  snapshotId: string;
  snapshotType: SnapshotType;
  captureEpochMs: number;
  bounds: Bounds;
  domText?: string;
  accessibleText?: string;       // from ARIA / accessibility tree
  linkUrls?: string[];           // landing / click-through URLs
  imageRefs?: string[];          // local references, not raw bytes
  visualCapture?: VisualCapture;
  extractionNotes: string[];     // audit trail: captured + limits
  privacy: SnapshotPrivacy;
}

/** The single seam to anything downstream. Implemented by the consumer; never imported here. */
interface CreativeSnapshotConsumer {
  handle(snapshot: CreativeSnapshot, candidate: AdCandidate): void | Promise<void>;
}
```

### Access-mode capability matrix

What each mode permits extracting (assign the mode *before* extraction):

| Access mode | Text | Links | Metadata | Visual crop | Best for |
|---|:--:|:--:|:--:|:--:|---|
| `dom_subtree_accessible` | ✅ | ✅ | ✅ | ✅ | native cards, inline sponsored modules |
| `cross_origin_iframe_metadata_only` | ❌ | limited | ✅ | ❌ (D1) | third-party iframe ads |
| `shadow_host_only` | limited | limited | ✅ | ✅ | web components |
| `canvas_region_only` | ❌ | ❌ | limited | ✅ | canvas-rendered creatives |
| `video_container_only` | limited | limited | ✅ | optional | video placements |
| `metadata_and_bounds_only` | ❌ | limited | ✅ | ❌ | fallback cases |

> Note: the matrix in the original design docs shows a visual crop for cross-origin iframes; **D1 overrides that** — in an in-page SDK, cross-origin pixel capture is impossible, so that cell is ❌ here.

### Ad-likelihood scoring signals (design reference for Phase 2)

`adLikelihood(c) = clamp( Σ positiveSignals − Σ negativeSignals , 0, 1 )`. Starting weights:

| Signal | Weight | Notes |
|---|--:|---|
| Explicit disclosure label ("Sponsored"/"Advertisement"/"Promoted") | +0.45 | Strongest single semantic signal. |
| Ad-like attribute tokens (`class~="ad-slot"`, `data-sponsored`) | +0.20 | Cheap but brittle. |
| Cross-origin iframe | +0.20 | Stronger with ad-like size. |
| Recommendation-widget language ("Recommended for you") | +0.18 | Common in sponsored modules. |
| CTA density ("Buy now"/"Install"/"Shop") | +0.15 | Captures promotional intent. |
| Sticky placement (fixed bottom banner) | +0.10 | Useful paired with CTA/label. |
| Standard ad dimensions (300×250, 728×90, 970×250) | +0.08 | Weak supporting evidence. |
| Late mutation after viewport approach | +0.08 | Indicates lazy-loaded placement. |
| Editorial-marker penalty | −0.25 | Reduces false positives. |
| Navigation/header penalty | −0.20 | Avoids selecting site chrome. |

Score bands: `0.00–0.39` unlikely (ignore) · `0.40–0.69` possible (extract in broad-recall mode) · `0.70–0.89` likely (extract by default) · `0.90–1.00` high-confidence (prioritize).

### Enforcement vocabulary note

Downstream actions are `allow · label · blur · block · escalate · report` (the field is `action`, not `decision`). This layer does **not** produce actions — it's listed only so the reader understands the consumer side.

---

## 7. Engineering principles

- **Simple over clever.** Write the most boring code that works. No abstraction until a second caller needs it. No frameworks or design patterns for their own sake.
- **Near-zero runtime dependencies.** This runs inside the user's page; every dependency is a liability. Justify any new *runtime* dep in §9 before adding it. Dev/test/build deps are fine.
- **Strict TypeScript.** `strict`, `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess` are on. Respect them; never loosen config to dodge an error. (Example consequence: omit an optional field entirely rather than setting it to `undefined`.)
- **Pure before DOM.** Keep scoring/config/util pure and DOM-free; keep browser-dependent code at the edges. Pure logic is unit-tested in the same commit.
- **Honest partial extraction.** When the browser blocks full access, capture what's permitted and *say so* in `extractionNotes`. Never fail silently or over-capture the page.
- **Degrade, never crash the host.** The pipeline never throws to the caller; failures become metrics (`snapshot.extraction_failed`).
- **Privacy by default.** Snapshots carry `containsRawDom: false`, `containsScreenshot: false` unless explicitly enabled. Capture candidate *regions*, not full pages; prefer metadata over raw HTML; ephemeral IDs; short TTL; no persistent cross-site identifiers; no `localStorage`/`sessionStorage`. There is a test enforcing the privacy defaults — keep it green.
- **Determinism.** Same page state → same snapshot, so captures can be replayed, debugged, and tested. Content-hash stable candidates.
- **Runtime discipline.** Cheap work first; batch mutations, prefilter, prioritize visible candidates, score before visual capture, debounce, apply backpressure. A detector that introduces scroll jank gets removed regardless of accuracy.

---

## 8. Working agreement (how to build this)

The build follows the execution plan in §10, in order, as a series of **small, independently shippable tickets**. The method is **walking skeleton first, then thicken each layer**: a dumb-but-complete pipeline runs end-to-end before any single component becomes smart, so every later ticket plugs into a running, tested system.

### Commit discipline — one small reviewable change per commit

- **One ticket sub-step per commit.** If a ticket is large, split it across commits. A reviewer should understand any diff in ~2 minutes.
- **Every commit must pass `npm run check`** (typecheck + tests). A pre-commit hook enforces this (`git config core.hooksPath .githooks` once per clone). **Never commit red.**
- **Conventional Commits:** `type(scope): summary`, where `type ∈ feat|fix|test|refactor|docs|chore|perf` and `scope` is the module (`contracts`, `scoring`, `detection`, `pipeline`, …). Reference the ticket in the body, e.g. `Ticket 2.2`.
- **Working code only.** No WIP commits, no commented-out code, no stray `console.log`.

### Definition of "shipped" (every ticket)

Merged, behind a green check, with unit tests for the new behavior, exported from the public surface where relevant, and §9 updated. Code existing is not "done" — tested + committed + state-updated is.

### Session protocol (so nothing is lost across restarts)

**Start of session**
1. Read this file's §5–§8 (rules/contracts/principles/agreement) and §9 (current state → next ticket).
2. Read the ticket's full entry in §10.
3. `git log --oneline -10` to see what already shipped.
4. State which ticket you're doing and the smallest first step.

**While working**
- Do **one ticket** (or one sub-step of a large one). Don't wander into adjacent tickets.
- Implement → `npm run check` green → commit small → repeat if the ticket spans commits.

**End of session (or when a ticket completes)**
1. Update §9: tick the ticket, move the **next-ticket pointer**, add a one-line session-log entry (date · what shipped · any decision/blocker).
2. Commit that doc update: `docs(progress): …`.
3. Safe to stop here. The next session reconstructs all context from this file + git history.

### Commands

```bash
npm run check      # typecheck + tests — the gate for every commit
npm run test       # tests only (vitest)
npm run typecheck  # tsc --noEmit
npm run build      # dist/ (ESM + CJS + d.ts)
```

### Hard "do not" list

- Don't add a runtime dependency without justifying it in §9.
- Don't use `localStorage`/`sessionStorage` or any persistent cross-site identifier.
- Don't couple to a consumer (no scoring/policy imports).
- Don't loosen `tsconfig` or skip the privacy-invariant test to make something pass.
- Don't relitigate D1–D6.
- Don't make large multi-concern commits.

---

## 9. Current state & progress tracker

> **This is the mutable section. Update it at the end of every ticket.** Everything above is (mostly) static spec.

### ▶ Current state

- **Status:** Milestone A ✅ · Milestone B ✅ · Milestone C in progress — tickets 3.1–3.5 shipped (feature extractors done); observer/detector layer (4.1–5.2) next.
- **Next ticket: `4.1 — PageObserver`** — MutationObserver + initial document scan; emits candidate elements.
- **After that:** `4.2` CandidateDetector, `4.3` backpressure & debounce.

### Open notes / blockers

- _(none)_ — D1–D6 are locked. Record any new blocker or proposed deviation here *before* acting on it.

### Ticket checklist

`[x]` done · `[~]` in progress · `[ ]` not started.

**Milestone A — Walking skeleton** ✅
- [x] 0.1 Toolchain & CI scaffold
- [x] 0.2 Browser test harness (happy-dom)
- [x] 0.3 Golden fixture (news page + expected.json)
- [x] 1.1 Core type contracts
- [x] 1.2 Util: ids, clock, hashing
- [x] 1.3 Config schema & defaults
- [x] 1.5 Stub pipeline end-to-end

**Milestone B — Scoring brain (pure, no DOM)** ✅
- [x] 2.1 Signal registry
- [x] 2.2 Ad-likelihood scorer
- [x] 2.3 Explainable breakdown

**Milestone C — Seeing the page (DOM)**
- [x] 3.1 Disclosure/label features
- [x] 3.2 Attribute & frame features
- [x] 3.3 CTA & promotional-language features
- [x] 3.4 Geometry features
- [x] 3.5 Feature aggregator (checkpoint: reproduce documented likelihoods)
- [ ] 4.1 PageObserver  ← **next**
- [ ] 4.2 CandidateDetector
- [ ] 4.3 Backpressure & debounce
- [ ] 5.1 Boundary analysis & grouping
- [ ] 5.2 Dedup & stability

**Milestone D — Capturing the creative**
- [ ] 6.1 AccessModeResolver
- [ ] 7.1 Extractor scaffold + dispatch
- [ ] 7.2 DOM-accessible extractor
- [ ] 7.3 Cross-origin iframe extractor
- [ ] 7.4 RegionCaptureService (privacy-gated; cross-origin = unavailable per D1)
- [ ] 7.5 Remaining mode extractors
- [ ] 7.6 extractionNotes audit trail

**Milestone E — Trust & operability**
- [ ] 8.1 Snapshot store + TTL
- [ ] 8.2 Content-hash cache
- [ ] 8.3 Privacy invariants
- [ ] 9.1 Counters
- [ ] 9.2 Detected/extracted events

**Milestone F — Make it real**
- [ ] 10.1 Full pipeline acceptance (golden fixture passes)
- [ ] 10.2 Browser demo harness
- [ ] 10.3 Performance budget tests

**Milestone — Hardening (post-MVP)**
- [ ] 11.1 Mobile extractor contract
- [ ] 11.2 Config-exposed signal weights
- [ ] 11.3 Reconciliation pass (naming/threshold drift)

### Golden acceptance target

`test/fixtures/news-page.html` + `expected.json` define the four-surface acceptance case. The whole layer is "done" when ticket 10.1 makes this pass end-to-end:

| Surface | Expected adLikelihood | Decision | Access mode | Snapshot type |
|---|--:|---|---|---|
| Sidebar iframe ad | ≈ 0.94 | extract | `cross_origin_iframe_metadata_only` | `iframe_region` |
| Sponsored native card | ≈ 0.91 | extract | `dom_subtree_accessible` | `dom_text_and_image` |
| Sticky bottom promo | ≈ 0.68 | extract (broad-recall only) | `dom_subtree_accessible` | `dom_text_and_image` |
| Editorial recommendation | ≈ 0.22 | ignore | `dom_subtree_accessible` | — |

Do **not** weaken the fixture to make code pass; fix the code.

### Session log (newest first)

- **2026-06-22** — Tickets 3.1 + 3.2 shipped. `extractDisclosureFeatures` + `extractAttributeFeatures` — first DOM feature modules. Notable: 80-char sibling length guard prevents large page sections from triggering nearby disclosure false positives. 104/104 tests green.
- **2026-06-22** — Tickets 2.2 + 2.3 shipped. **Milestone B complete.** `score()` + `scoreWithBreakdown()` returning `CandidateSignal[]` with signed contributions and explanations. 84/84 tests green.
- **2026-06-22** — Ticket 2.1 shipped. `SignalDefinition`/`SignalKind` types + `SIGNAL_REGISTRY` (10 signals: 8 positive, 2 negative) with documented weights. Snapshot-locked. 67/67 tests green. Branch: `feat/ad-creative-extractor-milestone-b`.
- **2026-06-22** — Ticket 1.5 shipped. Milestone A complete. `MetricsReporter`, `extractStub`, `CreativeDetectionPipeline` wired end-to-end. 63/63 tests green.
- **2026-06-18** — Ticket 1.3 shipped. `DetectionConfig`, `CreativeExtractionConfig`, `resolveConfig`. 43/43 tests green.
- **2026-06-17** — Tickets 0.1–0.3, 1.1, 1.2 shipped. Toolchain, browser harness, golden fixture, contracts, utils. 34/34 tests green.

---

## 10. Execution plan — phases & tickets

Each ticket: **goal · deliverable · acceptance/DoD · size · depends-on.** Sizes: **XS** ≈ ½ day, **S** ≈ 1 day, **M** ≈ 1–2 days (split further if it grows).

### Milestone A — Walking skeleton

The spine: a runnable pipeline taking a hardcoded `AdCandidate` through a stub extractor to a `metadata_only` snapshot with metrics — before any intelligence exists. **Start here (ticket 0.1).**

- **0.1 — Toolchain & CI scaffold.** *Goal:* repo builds/lints/tests in CI. *Deliverable:* configured repo + `clamp()` util + test. *DoD:* CI green; `build` emits ESM+CJS. *Size:* S.
- **0.2 — Browser test harness.** *Goal:* mount HTML and assert against a DOM. *Deliverable:* happy-dom test environment + a sample query test. *DoD:* runs in CI. *Size:* S. *Depends:* 0.1
- **0.3 — Golden fixture.** *Goal:* the acceptance target exists. *Deliverable:* `news-page.html` + `expected.json` (per surface: expected likelihood band, decision, access mode, snapshot shape). *DoD:* a loader test validates them against the contracts. *Size:* S. *Depends:* 0.1
- **1.1 — Core type contracts.** *Goal:* the typed vocabulary. *Deliverable:* the §6 interfaces + the 6 access modes + 6 snapshot types + `CreativeSnapshotConsumer`. *DoD:* exported, compiles strict, `expected.json` validates. **Lock canonical names here.** *Size:* S. *Depends:* 0.1
- **1.2 — Util: IDs, clock, hashing.** *Goal:* ephemeral IDs + deterministic content hash. *Deliverable:* `newEphemeralId`, `nowEpochMs`, `contentHash`. *DoD:* IDs ephemeral & unique; hash stable. *Size:* XS. *Depends:* 0.1
- **1.3 — Config schema & defaults.** *Goal:* the `detection.*`/`creativeExtraction.*` subset. *Deliverable:* typed config + defaults + `resolveConfig(partial)`. *DoD:* defaults match design; overrides merge; invalid values throw. *Size:* S. *Depends:* 1.1
- **1.5 — Stub pipeline end-to-end.** *Goal:* prove the spine. *Deliverable:* `CreativeDetectionPipeline` (threshold gate → stub extractor → consumer → metrics). *DoD:* one candidate driven fully through; snapshot + counts asserted. *Size:* S. *Depends:* 1.1, 1.2, 1.3

### Milestone B — Scoring brain (pure, no DOM)

- **2.1 — Signal registry.** *Goal:* encode the §6 signal table as data. *Deliverable:* each signal `{ name, weight, kind: positive|negative }` with the documented weights. *DoD:* registry exported; weights covered by a snapshot test so accidental edits are caught. *Size:* S. *Depends:* 1.1
- **2.2 — Scorer.** *Goal:* `clamp(Σpos − Σneg, 0, 1)`. *Deliverable:* pure `score(features) → number`. *DoD:* unit tests hit each score band. *Size:* S. *Depends:* 2.1
- **2.3 — Explainable breakdown.** *Goal:* auditability. *Deliverable:* scorer also returns `CandidateSignal[]` with per-signal `value · weight · contribution · explanation`. *DoD:* contributions reconcile to the score; each fired signal has a note. *Size:* S. *Depends:* 2.2

### Milestone C — Seeing the page (DOM)

- **3.1 — Disclosure/label features.** *Goal:* detect "Sponsored/Advertisement/Promoted", `aria-label`, nearby disclosure. *Deliverable:* `f(node) → { explicitDisclosure, accessibilityLabel, nearbyDisclosure }`. *DoD:* correct on fixture incl. ambiguous nearby case. *Size:* S. *Depends:* 0.2, 1.1
- **3.2 — Attribute & frame features.** *Goal:* ad-like attrs, iframe presence, cross-origin hint. *Deliverable:* `f(node) → { adAttrTokens, isIframe, crossOriginHint }`. *DoD:* cross-origin via `src` origin compare. *Size:* S. *Depends:* 0.2, 1.1
- **3.3 — CTA & promotional-language features.** *Goal:* CTA density + recommendation-widget language. *Deliverable:* `f(node) → { ctaDensity, recommendationLanguage }`. *DoD:* CTAs/rec-language raise; editorial prose doesn't. *Size:* S. *Depends:* 0.2, 1.1
- **3.4 — Geometry features.** *Goal:* bounds, standard ad sizes, sticky, editorial/nav penalties. *Deliverable:* `f(node) → { bounds, standardAdSize, sticky, editorialMarker, navOrHeader }`. *DoD:* matches expected on fixture. *Size:* M. *Depends:* 0.2, 1.1
- **3.5 — Feature aggregator.** *Goal:* one entry point. *Deliverable:* `extractFeatures(node) → Features` composing 3.1–3.4. *DoD:* **fixture surfaces through `extractFeatures` → `score` reproduce ≈0.94 / 0.91 / 0.68 / 0.22 within tolerance.** *Size:* S. *Depends:* 3.1–3.4, 2.2
  - 🎯 **Checkpoint:** the scorer produces the documented numbers from real DOM. The single most valuable validation milestone.
- **4.1 — PageObserver.** *Goal:* unified, batched candidate-event stream. *Deliverable:* wrap Mutation/Intersection/Resize + scroll into one debounced emitter; honor observer config flags. *DoD:* fixture mutations produce batched events off the main render path. *Size:* M. *Depends:* 1.3, 0.2
- **4.2 — CandidateDetector.** *Goal:* initial scan + observer-driven discovery scored via Phase 3. *Deliverable:* `onCandidate(cb)` + `start()`. *DoD:* emits raw candidates for all 4 fixture surfaces with scores. *Size:* M. *Depends:* 4.1, 3.5
- **4.3 — Backpressure & debounce.** *Goal:* deployability under load. *Deliverable:* `maxCandidatesPerView` cap, debounce, defer low-confidence under load. *DoD:* a 200-node flood test stays within cap and doesn't block. *Size:* S. *Depends:* 4.2
- **5.1 — Boundary analysis & grouping.** *Goal:* collapse a creative's node cluster. *Deliverable:* group by bounds overlap + text/CTA coverage. *DoD:* the fixture yields exactly 4 grouped candidates (not ~15). *Size:* M. *Depends:* 4.2
- **5.2 — Dedup & stability.** *Goal:* one stable candidate per creative; reuse on re-observation. *Deliverable:* content-hash dedup + stability check. *DoD:* re-running observers on an unchanged page produces no new candidates. *Size:* S. *Depends:* 5.1, 1.2

### Milestone D — Capturing the creative

- **6.1 — AccessModeResolver.** *Goal:* assign one of 6 modes *before* extraction. *Deliverable:* `resolve(candidate) → accessMode`. *DoD:* fixture mapping correct (iframe → `cross_origin_iframe_metadata_only`; native card → `dom_subtree_accessible`); ambiguous → `metadata_and_bounds_only`. *Size:* S. *Depends:* 5.2
- **7.1 — Extractor scaffold + dispatch.** *Goal:* replace the stub with a real `switch(accessMode)`; default → `metadata_only`. *Deliverable:* `extract(candidate)` dispatching to per-mode methods (others stubbed). *DoD:* every candidate yields a valid snapshot. *Size:* S. *Depends:* 6.1
- **7.2 — DOM-accessible extractor.** *Goal:* the richest mode. *Deliverable:* `dom_subtree_accessible` → `domText`, `linkUrls`, `imageRefs` (local refs), bounds, notes. *DoD:* native card → `dom_text_and_image` matching golden. *Size:* M. *Depends:* 7.1
- **7.3 — Cross-origin iframe extractor.** *Goal:* honest partial capture. *Deliverable:* `cross_origin_iframe_metadata_only` → iframe `src`, bounds, nearby label, **no internal DOM**; notes incl. `cross_origin_iframe`, `dom_not_accessible`, `capture_unavailable_cross_origin`. *DoD:* sidebar iframe → `iframe_region` matching golden; explicitly records DOM/visual inaccessibility (D1). *Size:* S. *Depends:* 7.1
- **7.4 — RegionCaptureService.** *Goal:* visual crop, privacy-gated. *Deliverable:* a service that, **only when `captureScreenshot: true`**, produces a `local://` crop for *same-origin/DOM-accessible* regions via an injected provider; otherwise no-op. *DoD:* off by default → no screenshot; cross-origin → records unavailable (D1, D6). *Size:* M. *Depends:* 7.1
- **7.5 — Remaining mode extractors.** *Goal:* coverage. *Deliverable:* `shadow_host_only`, `canvas_region_only`, `video_container_only`, `metadata_and_bounds_only`, each capturing only what the mode permits. *DoD:* each → valid snapshot with correct type + honest notes; unit-tested per mode. *Size:* M (splittable per mode). *Depends:* 7.1
- **7.6 — extractionNotes audit trail.** *Goal:* consistent provenance. *Deliverable:* shared note vocabulary populated across modes (successes + limits). *DoD:* every snapshot's notes accurately describe what was/wasn't captured. *Size:* XS. *Depends:* 7.2–7.5

### Milestone E — Trust & operability

- **8.1 — Snapshot store + TTL.** *Goal:* session-local, ephemeral, evicting store. *Deliverable:* `put/get/evict` keyed by ephemeral ID, `ttlEpochMs` honored. *DoD:* expired entries evicted; no cross-session persistence. *Size:* S. *Depends:* 1.2, 1.3
- **8.2 — Content-hash cache.** *Goal:* don't re-extract stable creatives. *Deliverable:* cache keyed by content hash + debounce window. *DoD:* unchanged creative not re-extracted within the window; changed one is. *Size:* S. *Depends:* 8.1, 5.2
- **8.3 — Privacy invariants.** *Goal:* enforce the default posture in code. *Deliverable:* assertions that every emitted snapshot has `containsRawDom: false` and `containsScreenshot: false` unless explicitly enabled. *DoD:* the invariant test fails loudly on any leak. *Size:* S. *Depends:* 7.6
- **9.1 — Counters.** *Goal:* operability. *Deliverable:* `MetricsReporter` with `candidate.emitted`, `candidate.below_threshold`, `snapshot.extraction_success`, `snapshot.extraction_failed`. *DoD:* counters move correctly across a fixture run. *Size:* S. *Depends:* 1.5
- **9.2 — Detected/extracted events.** *Goal:* privacy-safe observability. *Deliverable:* `creative.detected` (`adLikelihood`, `accessMode`, placement) + `creative.extracted` (`snapshotType`, `hasText`/`hasImage` booleans, `extractionNotes`) — **never raw content**. *DoD:* events fire once per stage; a test asserts no raw text/image bytes in any event. *Size:* S. *Depends:* 9.1, 7.6

### Milestone F — Make it real

- **10.1 — Full pipeline acceptance.** *Goal:* the end-to-end target. *Deliverable:* real orchestrator wiring detector → threshold → normalize → access mode → extract → store → consumer → metrics. *DoD:* **golden-fixture acceptance passes** (see §9 table: 2 extracted by default, sticky in broad-recall, editorial ignored; snapshots match `expected.json`). *Size:* M. *Depends:* Phases 4–9
- **10.2 — Browser demo harness.** *Goal:* see it work. *Deliverable:* a `demo/` page that loads a sample page, overlays detected candidates + scores, and renders resulting snapshots. *DoD:* runs locally; correctly highlights the 4 surfaces. *Size:* M. *Depends:* 10.1
- **10.3 — Performance budget tests.** *Goal:* deployability verified. *Deliverable:* tests asserting batching/debounce hold and no long main-thread task is introduced on a busy fixture. *DoD:* perf assertions green; budget documented. *Size:* S. *Depends:* 10.1

### Milestone — Hardening (post-MVP)

- **11.1 — Mobile extractor contract.** *Goal:* the unspecified native path. *Deliverable:* design + implement `AdCreative → CreativeSnapshot` handoff (no observers; host supplies candidates). *DoD:* same `CreativeSnapshot` shape from a synthetic native candidate. *Size:* M. *Depends:* 7.x. *(Needs a spec first.)*
- **11.2 — Config-exposed signal weights.** *Goal:* tunability. *Deliverable:* move the §6 weights into config. *DoD:* override changes scores; defaults unchanged. *Size:* S. *Depends:* 2.1, 1.3
- **11.3 — Reconciliation pass.** *Goal:* kill doc/code naming drift. *Deliverable:* one pass fixing any `MetricsStore`/`MetricsReporter`, threshold-sourcing, and `snapshotType` inconsistencies across code + docs. *DoD:* one canonical name per concept everywhere. *Size:* S. *Depends:* 1.1

---

## 11. Dependency graph & critical path

```mermaid
flowchart LR
  0.1[0.1 Toolchain] --> 0.2[0.2 DOM harness]
  0.1 --> 0.3[0.3 Golden fixture]
  0.1 --> 1.1[1.1 Contracts]
  1.1 --> 1.2[1.2 Utils]
  1.1 --> 1.3[1.3 Config]
  1.1 & 1.2 & 1.3 --> 1.5[1.5 Skeleton pipeline]
  1.1 --> 2.1[2.1 Signals] --> 2.2[2.2 Scorer] --> 2.3[2.3 Explain]
  0.2 & 1.1 --> 3x[3.1-3.4 Features] --> 3.5[3.5 Aggregator]
  2.2 --> 3.5
  1.3 & 0.2 --> 4.1[4.1 Observer] --> 4.2[4.2 Detector] --> 4.3[4.3 Backpressure]
  3.5 --> 4.2
  4.2 --> 5.1[5.1 Group] --> 5.2[5.2 Dedup]
  5.2 --> 6.1[6.1 Access mode] --> 7.1[7.1 Extractor]
  7.1 --> 7.2 & 7.3 & 7.4 & 7.5 --> 7.6[7.6 Notes]
  1.2 & 1.3 --> 8.1[8.1 Store] --> 8.2[8.2 Cache]
  7.6 --> 8.3[8.3 Privacy]
  1.5 --> 9.1[9.1 Counters] --> 9.2[9.2 Events]
  7.6 & 8.3 & 9.2 --> 10.1[10.1 Acceptance] --> 10.2[10.2 Demo] & 10.3[10.3 Perf]
```

**Critical path:** `1.1 → 3.x → 3.5 → 4.1 → 4.2 → 5.1 → 5.2 → 6.1 → 7.1 → 7.2 → 10.1`.
**Parallelizable once 1.1 lands:** scoring (Phase 2), storage (Phase 8), metrics (Phase 9) — good work for a second worker.

---

## 12. Repository layout

```
ad-creative-extraction/
├── ROADMAP.md           # THIS FILE — master context + plan + live state
├── CLAUDE.md            # short pointer/memory for Claude Code (optional; defers to this file)
├── README.md            # getting-started
├── docs/
│   └── execution-plan.md  # (the plan; also embedded here in §10)
├── src/
│   ├── contracts/       # the §6 data vocabulary — locked, change with care
│   ├── util/            # clamp, ids, clock, content hash
│   ├── config/          # detection/extraction schema + defaults + resolveConfig
│   ├── metrics/         # MetricsReporter
│   ├── extraction/      # CreativeExtractor (+ stub now; per-mode + RegionCapture later)
│   ├── pipeline/        # CreativeDetectionPipeline orchestrator
│   ├── scoring/         # (Phase 2) signal registry + scorer
│   ├── features/        # (Phase 3) DOM node → feature object
│   ├── detection/       # (Phase 4) PageObserver + CandidateDetector
│   ├── normalization/   # (Phase 5) grouping + dedup
│   ├── access/          # (Phase 6) AccessModeResolver
│   ├── storage/         # (Phase 8) snapshot store + cache
│   └── index.ts         # public surface
├── test/
│   └── fixtures/        # news-page.html + expected.json (the acceptance target)
├── .githooks/pre-commit # runs `npm run check`; enable via core.hooksPath
└── (package.json, tsconfig.json, vitest.config.ts, CI)
```

**Current state of `src/`:** nothing built yet. The tree above is the **target** structure; create each directory as its phase begins, starting with the scaffold in ticket 0.1. At the close of Milestone A, expect `contracts`, `util`, `config`, `metrics`, `extraction` (stub), and `pipeline` to exist and be tested.

---

## 13. Glossary

- **AdCandidate** — a detected likely-ad surface, pre-extraction.
- **CreativeSnapshot** — the normalized, privacy-aware extraction output; the layer's product.
- **CreativeSnapshotConsumer** — the downstream seam; anything that analyzes snapshots.
- **Access mode** — the browser-imposed capture constraint assigned before extraction (one of six).
- **Ad-likelihood** — continuous `[0,1]` score; how likely a candidate is worth extracting.
- **Broad-recall mode** — a lower-threshold extraction pass that also captures borderline surfaces.
- **Walking skeleton** — a minimal end-to-end pipeline built first, then thickened.
- **Golden fixture** — the committed news-page test case that defines layer-level "done".
- **In-page SDK** — runs as page JavaScript (vs a browser extension); the deployment context (D1).

---

*End of roadmap. This file plus the git history is the complete, durable context for the project. When in doubt, re-read §5 (decisions), §6 (contracts), and §8 (working agreement) before acting.*
