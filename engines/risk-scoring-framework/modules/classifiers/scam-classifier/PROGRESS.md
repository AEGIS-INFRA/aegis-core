# Progress

Execution log and current state for the scam classifier. A new session should be able
to read `CLAUDE.md` and this file and know exactly where the project stands.

## Current milestone

**Milestone 0 — Engineering Contract.**

Define what is being built, before any model or optimization code exists.

## Status

Approved 2026-09-01.

## Completed

- Created the project at
  `engines/risk-scoring-framework/modules/classifiers/scam-classifier`.
- Wrote the master roadmap at `docs/project-plan/Scam_Classifier_Roadmap.md` — locked
  decisions D1–D8, engineering targets, principles, working agreement, and
  Milestones 0–13.
- Wrote `docs/inference-contract.md` — the frozen input→probability→label behaviour:
  normalization order, placeholder substitution, tokenization, word and character
  n-gram definitions, vocabulary lookup, TF-IDF and L2 boundary, the 16 structural
  features with their transforms, feature vector assembly, model I/O, probability and
  label, manifest shape, a worked example, and the privacy boundary.
- Wrote `docs/architecture.md` — system shape, runtime flow, module boundaries,
  artifact definitions and versioning, privacy, failure modes, performance hypothesis,
  technology choices.
- Wrote `docs/metrics.md` — metric definitions, target rationale, the normative
  definition of "classifier asset size", and reporting discipline.
- Wrote `CLAUDE.md` — durable engineering guidance and the list of things a future
  session must not accidentally change.

No code, no dependencies, no package configuration. Milestone 0 is documentation only.

## Acceptance checks

Milestone 0 is accepted if the documentation alone answers these questions. Each is
answerable from the file listed.

| Question | Answered in |
|---|---|
| What does Python do with a given input string? | `inference-contract.md` §1–§8, worked example §12 |
| What must TypeScript do? | same contract; parity hazards in `CLAUDE.md` |
| What constitutes the model package? | `architecture.md` §5.1, `metrics.md` §5 |
| What are the target metrics? | `metrics.md` §1, roadmap §6 |
| What may leave the browser? | `inference-contract.md` §13, `architecture.md` §6 |
| What produces the final probability? | `inference-contract.md` §10 — `sigmoid(logit / temperature)` |
| What produces the final label? | `inference-contract.md` §10 — `p >= threshold` |

No executable checks exist at this milestone; there is nothing to run yet.

## Decisions

- **Project location.** Lives under `modules/classifiers/` inside the existing
  `risk-scoring-framework` engine rather than as a new top-level repository. The
  reference architecture allows adjusting layout to fit the existing repository.
- **Roadmap location.** The static spec sits in `docs/project-plan/`, matching the
  convention set by the Ad Creative Extractor, with mutable state here.
- **npm, not pnpm** (D8). `aegis-core` already uses npm workspaces with a committed
  `package-lock.json`; matching the repository beats the reference stack.
- **Commit style.** Short human titles for this project, rather than the
  conventional-commit prefixes used elsewhere in `aegis-core`. The project spec is the
  more specific instruction.
- **Structural features are computed on the raw string**, before normalization.
  Uppercase ratio, newline count, and non-ASCII ratio are destroyed by normalization,
  so they cannot be measured after it.
- **L2 normalization applies to the text block only.** Structural features are
  appended afterwards and scaled by a single `metaFeatureScale` constant. Including
  them in the norm would let documents with many text features crush the structural
  signal.
- **Single logit output**, not a two-class softmax. scikit-learn's binary
  `coef_`/`intercept_` are already shaped for it, and it keeps the ONNX graph smaller.
- **`log1p` for count-like structural features**, ratios left untransformed. Bounds
  unbounded counts without a hand-tuned cap, and `log1p(0) = 0` keeps absent signals at
  zero.
- **Sixteen structural features** as listed in the contract. `emailCount` was included
  over a URL/text length ratio; both are defensible and the choice is recorded rather
  than argued.
- **NFKC over NFC.** Folds the compatibility characters used for evasion — fullwidth
  Latin, mathematical alphanumerics, ligatures — onto ASCII.

## Known issues

- **Case-conversion parity is asserted, not proven.** Python's `str.lower()` and
  JavaScript's `toLowerCase()` are believed to agree, including on final sigma, but
  this has not been tested. Fixtures must cover `İ` (U+0130), `ß`, `Σ`/`ς`, and Turkish
  dotless `ı` in Milestone 7.
- **Token class parity is asserted, not proven.** Python's `\w` and JavaScript's
  `[\p{L}\p{N}_]` are close but not identical by construction. Needs fixture coverage
  for non-Latin scripts, combining marks, and emoji.
- **Placeholder regexes are described by intent, not written out.** They are defined
  once in Python at Milestone 3 and transliterated with a proving fixture, to avoid two
  competing sources of truth in prose.

## Metrics

None. No dataset, model, or artifact exists yet.

Targets are recorded in `docs/metrics.md` §1 and roadmap §6:
asset size < 500 KiB (~280 KiB stretch), warm P90 < 15 ms (~10 ms stretch), startup
< 200 ms, hard-negative FPR < 3%, ECE < 0.05.

## Next milestone

**Milestone 1 — Repository and Browser Skeleton.**

Smallest practical development environment: Python workspace, TypeScript/Vite web
workspace, Web Worker, minimal page, `.gitignore`, development commands. No classifier
— the Worker returns a placeholder result.

Acceptance: the dev command launches the app, and typing text returns a dummy
classification through the Worker.

Not started. Milestone 0 is approved, so Milestone 1 is unblocked.

## Session log (newest first)

**2026-09-01 — Milestone 0 approved.** Verified the branch is fully synced with
`origin/feat/risk-scoring/scam-classifier-contract` before approval.

**2026-09-01 — Milestone 0 rebased onto the real history.** The first attempt was
committed on a local `main` that shares no ancestry with `origin/main` and nests the
whole project one level deeper under `aegis-core/`, so GitHub refused the pull request.
Rebuilt the same three commits on a branch off `origin/main`
(`feat/risk-scoring/scam-classifier-contract`) with root-relative paths. Content is
unchanged apart from path references. The abandoned branch was
`feat/risk-scoring-classifiers`.

**2026-08-31 — Milestone 0.** Created the project scaffold under
`modules/classifiers/`, wrote the roadmap, inference contract, architecture, metrics,
and `CLAUDE.md`. Documentation only. Presented for review.
