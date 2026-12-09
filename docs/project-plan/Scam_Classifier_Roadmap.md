# SCAM CLASSIFIER — MASTER ROADMAP & CONTEXT

Static spec for `engines/risk-scoring-framework/modules/classifiers/scam-classifier`.

This document owns the **milestones, targets, and locked decisions**. Mutable execution
state lives in the project's `PROGRESS.md`; durable engineering guidance lives in its
`CLAUDE.md`. Never duplicate content between the three.

---

## Table of Contents

1. What this project is
2. Why it exists
3. Where this layer fits
4. Architecture
5. Locked decisions (D1–D8)
6. Engineering targets
7. Engineering principles
8. Working agreement
9. Execution plan — Milestones 0–13
10. Repository layout
11. Glossary

---

## 1. What this project is

A production-quality **scam text classifier that runs entirely inside the browser**.

Logistic Regression over text n-grams plus structural/meta features. Python trains,
evaluates, and exports. TypeScript extracts features in the browser. ONNX Runtime
Web (WASM) executes the linear model inside a Web Worker.

There is no server-side inference and no network round-trip for classification.

## 2. Why it exists

AEGIS classifies user-visible text for scam risk. Sending that text to a server is
both a privacy liability and a latency cost. A small linear model over sparse text
features is accurate enough for this task and cheap enough to ship to the client,
so the correct engineering answer is to run it on-device.

Logistic Regression is chosen deliberately over a neural model: it quantizes to a
few hundred KiB, executes in single-digit milliseconds, and its per-feature
coefficients make false positives directly auditable.

## 3. Where this layer fits

```
risk-scoring-framework/
  modules/
    classifiers/
      scam-classifier/   ← this project: text → calibrated scam probability
```

The classifier is a **signal producer**. It emits a calibrated probability and a
label. It does not decide policy, does not apply enforcement, and does not import
from scoring, policy, or product packages. Consumers combine its output with other
signals.

## 4. Architecture

```
                    TRAINING (Python, offline)
  labelled corpus
        │
        ├── normalize ──► word n-grams ─┐
        │                char n-grams ──┼─► TF-IDF ─► prune ─► LogisticRegression
        │                               │
        └── structural features ────────┘
                                              │
                                              ▼
                             export ─► model.onnx (MatMul → Add)
                                       vocab.bin
                                       idf.f32
                                       manifest.json


                    INFERENCE (browser, online)
  text
   │
   ▼
  Web Worker
   │
   ├── normalize (TypeScript — mirrors Python exactly)
   ├── word n-grams + char 3/4/5-grams ─► vocab lookup ─► TF-IDF ─► L2
   ├── structural features ─► scale
   │
   ▼
  Float32Array[1, N]
   │
   ▼
  ONNX Runtime Web (WASM) ─► logit
   │
   ▼
  sigmoid(logit / temperature) ─► probability
   │
   ▼
  probability >= threshold ─► label
```

Feature extraction stays in TypeScript. The ONNX graph stays trivial. This split is
deliberate — see D3.

## 5. Locked decisions (D1–D8)

These are settled. Do not relitigate them without an explicit decision record.

**D1 — Text never leaves the device.**
Classification input is never transmitted, logged remotely, or included in telemetry.
The browser may fetch static classifier assets at startup. Nothing else goes out.
Non-negotiable.

**D2 — Python is the canonical inference implementation** until TypeScript parity is
demonstrated and recorded (Milestone 7). Where the two disagree before that point,
Python is correct by definition.

**D3 — The ONNX graph stays minimal:** `MatMul → Add → logit`. Feature extraction is
not embedded in the graph. This keeps the model small, the runtime fast to
initialize, and the feature pipeline debuggable in the browser.
*Clarified at Milestone 9:* an INT8 model may decode its stored weights in the graph
(`Cast → Mul` on the weight initializer) before the same `MatMul → Add`. Nothing in
the graph touches the features beyond the FP32 form; see `inference-contract.md` §9.

**D4 — Runtime constants live in `manifest.json`,** never in TypeScript source.
This covers threshold, temperature, feature counts, char n-gram sizes, and
meta-feature scale.

**D5 — Feature ordering is frozen by the artifact contract.** Text features occupy
indices `[0, T)` in vocabulary order; structural features occupy `[T, T+M)` in the
order fixed in `docs/inference-contract.md`. Any incompatible change requires a
`schemaVersion` bump, and the runtime must reject mismatched schema versions rather
than silently continuing.

**D6 — Calibration is fitted against the deployed artifact.** If INT8 ships, ECE and
temperature are measured and fitted on the INT8 model, not on FP32.

**D7 — Systematic false positives are fixed with data and retraining,** not with
hand-written keyword exceptions. Heuristic rules require documented evidence that
the data approach cannot solve the problem.

**D8 — The monorepo's package manager is npm.** The reference architecture for this
project suggests pnpm; `aegis-core` already uses npm workspaces with a committed
`package-lock.json`, and matching the repository wins.

## 6. Engineering targets

These are **targets to measure against, not assumptions to reproduce**. Report
deviations honestly rather than tuning the implementation to hit a number.

| Target | Goal | Stretch |
|---|---|---|
| Classifier asset size | < 500 KiB | ~280 KiB |
| Warm inference latency | P90 < 15 ms | ~10 ms |
| Startup to READY | < 200 ms | — |
| Hard-negative FPR | < 3% | — |
| Calibration ECE | < 0.05 | — |

"Classifier asset size" means `model.onnx + vocab.bin + idf.f32 + manifest.json`.
It excludes the ONNX Runtime Web WASM engine, which is shared runtime infrastructure
rather than a classifier artifact. See `docs/metrics.md`.

## 7. Engineering principles

Do not over-engineer this project. Use boring, well-supported, industry-standard
tools.

Prefer simple code over abstractions; explicit data structures over frameworks;
standard libraries over custom infrastructure; small modules over elaborate
architecture; measurable improvements over speculative optimization; readable
implementations before optimized ones; direct solutions over generalized systems;
local scripts over services; configuration files over hard-coded constants.

Do not introduce microservices, databases, container orchestration, Docker,
dependency injection frameworks, complex build systems, plugin systems, deep class
hierarchies, speculative interfaces, premature optimization, or premature test
infrastructure.

Given two reasonable implementations, take the simpler one unless there is a
concrete reason not to.

**Performance discipline.** Never optimize because something looks slow. Capture the
number before the change and after it. Do not keep complexity that produces an
insignificant improvement. Do not change several performance-sensitive algorithms at
once.

**Dependency discipline.** Before adding a dependency: is the standard library
enough? Does an existing dependency solve it? Is it maintained and commonly used?
Does it meaningfully reduce complexity? What does it cost in browser bundle size?
Keep browser runtime dependencies particularly small.

## 8. Working agreement

Work proceeds **one milestone at a time**. The project owner approves each milestone.
Do not begin the next milestone before explicit approval.

At the start of a milestone: read `CLAUDE.md`, read `PROGRESS.md`, inspect the
repository, summarize what exists, state what will change, state what will not
change, keep the scope tight.

Inside an approved milestone, use senior engineering judgment on implementation
details without seeking per-file approval. Stop for clarification only when a
decision would materially change architecture, external behavior, privacy, package
format, compatibility, or scope. Otherwise choose the simplest reasonable option and
document it.

At the end of a milestone: run the acceptance checks, fix what they surface, review
the diff, delete unnecessary code, confirm nothing unrelated crept in, update
`PROGRESS.md`, update `CLAUDE.md` only if durable guidance changed, commit in small
reviewable pieces, present the result, and stop.

**Commits.** Small and coherent — roughly 1–4 per milestone. Short human titles in
the style of `Add character n-gram features` or `Prune text features`. Not
`Milestone 4 complete`, not `feat: implement comprehensive architecture`, not
`Updates`. This project uses that style rather than the conventional-commit prefixes
used elsewhere in `aegis-core`. Do not rewrite or squash approved commits.

**Testing.** No comprehensive suite during the early milestones. Every milestone must
still be demonstrably correct via lightweight executable acceptance checks — CLI
commands, dataset reports, parity scripts, model metrics, browser checks. A tiny
automated check that is obviously valuable and cheap is fine. Formal tests come
after the architecture stabilizes.

## 9. Execution plan — Milestones 0–13

### Milestone 0 — Engineering contract
Define what is being built before any model or optimization code exists. Deliver
`CLAUDE.md`, `PROGRESS.md`, `docs/architecture.md`, `docs/inference-contract.md`,
`docs/metrics.md`.

*Acceptance:* from the documentation alone an engineer can answer — what does Python
do with a given input string, what must TypeScript do, what constitutes the model
package, what are the target metrics, what may leave the browser, what produces the
final probability, what produces the final label.

### Milestone 1 — Repository and browser skeleton
Smallest practical development environment: Python workspace, TypeScript/Vite web
workspace, Web Worker, minimal page, `.gitignore`, development commands. No
classifier yet — the Worker returns a placeholder result.

*Acceptance:* the dev command launches the app; typing text returns a dummy
classification through the Worker.

### Milestone 2 — Dataset and evaluation pipeline
Reproducible data handling and metrics before serious model work. Schema:
`id, text, label, source, category, split`. Stable train/validation/test splits plus
a dedicated hard-negative evaluation set. Splits must not silently reshuffle between
runs.

*Acceptance:* a dataset report command prints useful corpus statistics. No trained
model required.

### Milestone 3 — FP32 baseline
Boring and correct: word unigrams + bigrams, TF-IDF, Logistic Regression. No size
optimization. Deliver train, evaluate, and CLI predict commands. Establishes the
baseline every later implementation is compared against.

### Milestone 4 — Full feature system
Add word n-grams, char 3/4/5-grams, and ~16 structural features. Add a feature
inspection CLI that shows influential features for a prediction. Compare against the
baseline and document the effect.

### Milestone 5 — Feature pruning
Train large, then rank text features by learned importance. For each candidate count
(50k, 40k, 30k, 25k, 20k, 15k, 10k): select, rebuild the feature system, **retrain**,
evaluate. Truncating the final matrix does not count. Produce a comparison report and
choose the count at the quality/size knee — 20,000 is a starting hypothesis, not a
requirement.

### Milestone 6 — Minimal FP32 ONNX
Export the linear classifier as `MatMul → Add → logit`. Deliver `model.fp32.onnx` and
`manifest.json`, plus a parity command comparing scikit-learn against ONNX Runtime
over representative examples. Numerical differences must be insignificant and
documented.

### Milestone 7 — TypeScript feature parity
A readable, unoptimized browser feature extractor split into small modules
(`normalize`, `wordNgrams`, `charNgrams`, `metaFeatures`, `featureVector`). Shared
fixtures; tooling to inspect both vectors.

*Critical acceptance:* for representative inputs, Python and TypeScript produce
matching active feature indices, feature values, structural values, and ordering,
within reasonable floating-point tolerance. **Do not proceed while parity is
unresolved.**

### Milestone 8 — Offline browser inference
First real end-to-end browser classifier. Minimal UI showing label, probability,
feature-extraction latency, ONNX latency, and total latency. Correctness first — no
latency optimization.

*Privacy acceptance:* after static assets load, classification issues no network
request containing user input, verifiable in DevTools.

### Milestone 9 — INT8 quantization and calibration
Produce `model.fp32.onnx` and `model.int8.onnx`. Evaluate both. Fit temperature
scaling against the deployed INT8 artifact and store the result in `manifest.json`.
Report FP32 metrics, INT8 metrics, INT8 ECE before and after calibration, and both
sizes.

### Milestone 10 — Browser performance
Profile first. Instrument normalization, word features, char features, vocabulary
lookup, vector preparation, TF-IDF, meta features, ONNX inference, calibration, and
total. Build a repeatable warm benchmark reporting P50/P90/P95/P99/mean/startup over
a representative corpus, with hardware and browser recorded.

Optimize only what measurement justifies, in roughly this order: remove substring
allocations; scan code points directly; rolling FNV-1a or equivalent; reusable typed
buffers; track touched indices; clear only touched indices; encode feature namespace
into the hash seed; reduce repeated character passes; typed-array vocabulary lookup.
Measure after each change. Keep each optimization independently reviewable.

### Milestone 11 — Binary runtime assets
Move to `model.onnx`, `vocab.bin`, `idf.f32`, `manifest.json`. Straightforward binary
layouts — raw Float32 for IDF, the simplest vocabulary representation meeting runtime
and auditability needs. No serialization framework. Measure asset fetch, vocabulary
decode, IDF load, ORT init, model init, and total READY time.

### Milestone 12 — Hard-negative quality pass
Rank benign examples by scam probability, inspect the worst, and use feature
contribution tooling to find repeated shortcuts. Build targeted hard negatives from
retail promotions, shipping and delivery updates, legitimate account alerts,
appointment reminders, verification-code expiry, subscription notices, and other
legitimately urgent language. Improve data, retrain, evaluate — per D7. If structural
features dominate incorrectly, run a small documented scaling sweep, not a
hyperparameter framework.

### Milestone 13 — Production artifact
A boring, versioned package: `classifier-v1/{model.onnx, vocab.bin, idf.f32,
manifest.json}`. The runtime rejects incompatible schema versions.

*Final report:* asset sizes broken down by file; PR-AUC, precision, recall, FPR,
hard-negative FPR, ECE; startup latency and warm P50/P90/P95/P99 — with the hardware,
browser, and environment used.

*Acceptance:* the classifier loads locally, operates with the network disconnected
after load, classifies arbitrary text, produces a calibrated probability, and meets
or clearly reports deviations from the quality, size, and performance targets.

### Later — formal tests
After the production architecture is approved: normalization golden tests,
feature-vector golden tests, Python/TypeScript parity regression tests, ONNX parity
tests, artifact compatibility tests, calibration regression tests, browser
integration tests, benchmark regression thresholds.

## 10. Repository layout

Target shape, built up milestone by milestone. Only `docs/` and the two top-level
documents exist after Milestone 0.

```
scam-classifier/
├── CLAUDE.md                    durable engineering guide
├── PROGRESS.md                  execution log and current state
├── README.md                    M1
├── pyproject.toml               M1
├── package.json                 M1
├── docs/
│   ├── architecture.md
│   ├── inference-contract.md
│   └── metrics.md
├── training/
│   ├── data/                    source datasets and frozen splits
│   ├── src/                     importable training library
│   ├── scripts/                 CLI entry points
│   └── artifacts/               generated intermediate outputs
├── web/
│   ├── src/
│   │   ├── classifier/          feature extraction + inference
│   │   ├── worker/              Web Worker entry
│   │   └── ui/                  minimal dev/benchmark page
│   └── public/
├── shared/
│   └── fixtures/                parity fixtures shared by Python and TypeScript
├── benchmarks/
└── artifacts/
    └── classifier/              versioned production packages
```

The roadmap sits outside the project (here, in `docs/project-plan/`) to match the
convention set by the Ad Creative Extractor.

## 11. Glossary

**Classifier assets** — `model.onnx`, `vocab.bin`, `idf.f32`, `manifest.json`. The
files the size budget applies to.

**ECE** — Expected Calibration Error. How far predicted probabilities sit from
observed frequencies, averaged over probability bins.

**Hard negative** — a legitimate message that superficially resembles a scam:
delivery notifications, expiring verification codes, genuine account alerts.

**Hard-negative FPR** — false-positive rate measured on the dedicated hard-negative
evaluation set, not on the general test set.

**Meta / structural features** — the fixed-size block of numeric features derived from
message shape rather than vocabulary.

**Parity** — Python and TypeScript producing identical feature vectors for the same
input, within floating-point tolerance.

**Temperature scaling** — dividing the logit by a fitted scalar before the sigmoid, to
correct systematic over- or under-confidence.

**Warm latency** — inference time after the model is loaded and the runtime has been
exercised by warm-up iterations.
