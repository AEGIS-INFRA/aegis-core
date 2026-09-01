# CLAUDE.md — Scam Classifier

AI context file for
`engines/risk-scoring-framework/modules/classifiers/scam-classifier`.

Durable engineering guidance only. Not a diary — execution state belongs in
`PROGRESS.md`.

## How to orient yourself

1. Read `PROGRESS.md` (this directory) for the current milestone, its status, and open
   issues.
2. Read the roadmap at `docs/project-plan/Scam_Classifier_Roadmap.md` for the full
   spec — locked decisions, targets, and Milestones 0–13.
3. Read `docs/inference-contract.md` before touching anything that transforms text.
4. Run `git log --oneline -10` to see what has shipped.

## Source of truth split

| File | Owns |
|---|---|
| `docs/project-plan/Scam_Classifier_Roadmap.md` | Static spec: decisions D1–D8, targets, principles, working agreement, Milestones 0–13 |
| `docs/inference-contract.md` | The frozen input→probability→label behaviour |
| `docs/architecture.md` | Module boundaries, artifacts, failure modes |
| `docs/metrics.md` | Metric definitions and target rationale |
| `CLAUDE.md` (this file) | Durable rules a future session must not break |
| `PROGRESS.md` | Mutable state: current milestone, completed work, decisions, metrics |

**Never duplicate content between them.** Progress updates go in `PROGRESS.md` only.

## Purpose

A scam text classifier that runs entirely in the browser. Logistic Regression over
text n-grams plus structural features. Python trains and exports; TypeScript extracts
features; ONNX Runtime Web executes the model in a Web Worker.

The classifier is a signal producer. It emits a calibrated probability and a label. It
does not decide policy and does not import from AEGIS scoring, policy, or product
packages.

## Locked decisions — do not relitigate

- **D1** Text never leaves the device. Only static assets may be fetched. Non-negotiable.
- **D2** Python is canonical until TypeScript parity is demonstrated (M7).
- **D3** The ONNX graph stays `MatMul → Add → logit`. Feature extraction stays in TypeScript.
- **D4** Runtime constants live in `manifest.json`, never as literals in TypeScript.
- **D5** Feature ordering is frozen. Changing it requires a `schemaVersion` bump, and the runtime must reject unknown schema versions.
- **D6** Calibration is fitted against the deployed artifact. If INT8 ships, fit on INT8.
- **D7** Systematic false positives are fixed with data and retraining, not keyword rules.
- **D8** Package manager is npm, matching the `aegis-core` monorepo.

Full text in the roadmap, §5.

## Things a future session must not accidentally change

- Normalization, tokenization, or n-gram definitions, without a `schemaVersion` bump.
- Vocabulary ordering — position in `vocab.bin` *is* the feature index.
- The structural feature list or its order — 16 features, fixed sequence.
- The L2 normalization boundary: applied to the text block only, never to the meta block.
- The IDF formula — scikit-learn smoothed, so exported values match training.
- Dataset splits. Do not reshuffle between runs.
- The manifest as the single home for threshold, temperature, feature counts, and scales.

## Parity requirement

Python and TypeScript must produce identical feature vectors for the same input,
within floating-point tolerance: same active indices, same values, same structural
values, same ordering.

Two known parity hazards, both documented in the inference contract:

- **Code points, not UTF-16 units.** Character n-grams slide by code point. Naive
  `charAt`/`slice` splits astral characters and silently breaks parity.
- **Token class definitions differ.** Python's `\w` and JavaScript's
  `[\p{L}\p{N}_]` are close but not identical. Fixtures must cover non-Latin scripts,
  combining marks, and emoji.

Fixtures live in `shared/fixtures/` and are run by both implementations.

## Artifact rules

Classifier assets are exactly `model.onnx`, `vocab.bin`, `idf.f32`, `manifest.json`.
The < 500 KiB budget applies to those four and excludes the ORT WASM engine.

`schemaVersion` versions the contract; `modelVersion` versions the weights at a fixed
contract. Retraining without a contract change bumps only `modelVersion`.

Do not commit caches, temporary outputs, or generated intermediates. Commit production
artifacts only when they are intentionally part of a milestone. Every committed
artifact needs a documented regeneration command.

## Working method

One milestone per session. Do not start the next milestone before explicit approval
from the project owner.

Inside an approved milestone, use senior engineering judgment on implementation
details without asking per file. Stop for clarification only when a decision would
materially change architecture, external behaviour, privacy, package format,
compatibility, or scope. Otherwise take the simplest reasonable option and document it.

Before presenting a milestone: run the acceptance checks, review the full diff, delete
unnecessary code, confirm nothing unrelated crept in, update `PROGRESS.md`, and update
this file only if durable guidance changed.

## Engineering stance

Do not over-engineer. Boring, well-supported tools. Simple code over abstractions,
explicit data structures over frameworks, small modules over elaborate architecture,
readable before optimized, direct over generalized.

No microservices, databases, Docker, DI frameworks, plugin systems, deep class
hierarchies, speculative interfaces, or premature test infrastructure.

**Never optimize without measuring first.** Capture the number before the change and
after it. Change one performance-sensitive thing at a time. Revert complexity that
buys an insignificant gain.

**Before adding a dependency:** is the standard library enough? Does an existing
dependency cover it? Is it maintained and widely used? Does it meaningfully reduce
complexity? What does it cost in browser bundle size? Keep browser runtime
dependencies particularly small.

## Testing

No comprehensive suite during early milestones. Each milestone must still be
demonstrably correct through lightweight executable acceptance checks — CLI commands,
dataset reports, parity scripts, model metrics, browser checks. Small cheap automated
checks are fine when obviously valuable. Formal tests come after the architecture
stabilizes.

## Commits

Short human titles: `Add character n-gram features`, `Prune text features`,
`Export linear model to ONNX`.

Not `Milestone 4 complete`, not `feat: implement comprehensive architecture`, not
`Updates`.

This project uses plain titles rather than the conventional-commit prefixes used
elsewhere in `aegis-core`. Roughly 1–4 commits per milestone — one coherent change
each, neither one giant commit nor dozens of mechanical ones. Do not rewrite or squash
approved commits.

Commits are authored by the repository owner. Do not add co-author trailers.

## Commands

Established in Milestone 1. This section is updated as commands land — leave it
accurate or empty, never aspirational.

_None yet; Milestone 0 is documentation only._
