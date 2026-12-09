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
  INT8 may add `Cast → Mul` on the stored weights only — never `DequantizeLinear`,
  which ONNX Runtime fuses into a kernel that quantizes the features too.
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
- The `tsconfig.json` lib list. TypeScript's `DOM` and `WebWorker` libs conflict, so
  only `DOM` is enabled and the Worker declares the narrow global shape it uses.
  Adding `WebWorker` to fix a missing Worker type will break the page build instead.
- The raw text is what gets classified. Structural features are measured on the raw
  string, so the page and Worker must not trim or otherwise clean it first.
- The ORT WASM engine is served from this origin through an explicit `wasmPaths`.
  Never point it at a CDN or leave it to ORT's own resolution (D1).

## Parity requirement

Python and TypeScript must produce identical feature vectors for the same input,
within floating-point tolerance: same active indices, same values, same structural
values, same ordering.

Two known parity hazards, both documented in the inference contract:

- **Code points, not UTF-16 units.** Character n-grams slide by code point. Naive
  `charAt`/`slice` splits astral characters and silently breaks parity.
- **Regex shorthands mean different things.** JavaScript's `\d` and `\b` are ASCII
  only, its `\s` differs from Python's in six code points, and Python's ignore-case
  `[a-z]` also matches `İ` and `ı`. The TypeScript modules spell out what Python means
  instead of using the shorthand. Never "simplify" one back to `\d`, `\s`, `\b` or
  `.trim()`.

When TypeScript and Python disagree, fix TypeScript. Changing Python changes the
feature space.

Fixtures live in `shared/fixtures/parity.jsonl`: inputs only, with Python computed
live. Run `feature_parity` after any change to feature code on either side. It runs
the whole corpus, because the corpus has caught what the fixtures missed.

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

Every commit in this project is prefixed, then a short human title:

```
[risk-scoring][classifiers][scam] Add character n-gram features
[risk-scoring][classifiers][scam] Prune text features
[risk-scoring][classifiers][scam] Export linear model to ONNX
```

After the prefix, write an imperative summary of what changed. Not
`Milestone 4 complete`, not `feat: implement comprehensive architecture`, not
`Updates`. Do not put milestone numbers in the title unless the number genuinely
adds clarity.

The prefix is specific to this project; the rest of `aegis-core` uses
conventional-commit or `type[scope]:` styles. Approved commits are not rewritten, so
the history carries two earlier forms: the Milestone 0 commits predate the convention
and keep their plain titles, and the Milestone 1 commits use an underscore
(`[risk_scoring]`). Hyphens are correct from Milestone 2 onward.

Roughly 1–5 commits per milestone, each a single coherent change that a reviewer can
read in about two minutes. Neither one giant commit nor dozens of mechanical ones.

Commits are authored by the repository owner. Do not add co-author trailers.

## Commands

Run from this directory. It is **not** an npm workspace member — the root
`workspaces` globs (`packages/*`, `engines/*`) do not reach this path — so `npm
install` here creates a local `node_modules`.

```bash
npm install        # browser toolchain
uv sync            # Python training environment

npm run assets     # copy the exported package into web/public/classifier/; run after export
npm run bench:corpus  # write the test and hard-negative texts to web/public/bench/ for bench.html
npm run bench      # Chrome over dist/: cold and warm startup, then warm latency; JSON report (--out)
npm run dev        # Vite dev server for the classifier page
npm run build      # production build into dist/
npm run preview    # serve the production build
npm run typecheck  # tsc --noEmit
npm run check      # gate before committing
```

Python entry points run as `uv run python -m training.scripts.<name>` from this
directory.

```bash
uv run python -m training.scripts.download_sources  # fetch the public corpora into training/data/raw/
uv run python -m training.scripts.build_dataset     # build training/data/corpus.jsonl (offline)
uv run python -m training.scripts.dataset_report    # corpus statistics; non-zero if unfit to train on

uv run python -m training.scripts.train             # fit on the train split; --features word|full
uv run python -m training.scripts.tune              # choose metaFeatureScale and C on validation
uv run python -m training.scripts.prune             # rank, rebuild and retrain at each vocabulary size
uv run python -m training.scripts.evaluate          # metrics, control, and --against another model
uv run python -m training.scripts.predict "<text>"  # classify arguments, or stdin line by line
uv run python -m training.scripts.inspect "<text>"  # the features that drove one prediction
uv run python -m training.scripts.export            # model.onnx (deployed), model.fp32.onnx, model.int8.onnx, manifest.json, vocab.json, idf.json into training/artifacts/onnx/
uv run python -m training.scripts.calibrate         # FP32 against INT8, fit temperature on the deployed graph into manifest.json; run after export
uv run python -m training.scripts.parity            # each graph against its own stored weights in float64; non-zero on drift
uv run python -m training.scripts.feature_parity    # Python against TypeScript features, stage by stage; needs Node 22
uv run python -m training.scripts.browser_parity    # Python ORT against the Worker's path under Node, both on model.onnx; non-zero on drift

node web/tools/features.mjs training/artifacts/onnx --text "<text>"  # the TypeScript extractor's stages for one input
node web/tools/classify.mjs training/artifacts/onnx --text "<text>"  # the browser classifier's probability and label
```

The page loads its assets from `web/public/classifier/`, a gitignored copy. After any
`export`, run `npm run assets` before `dev` or `build`, or the page serves the previous
model. Check privacy on a production build (`build` then `preview`), never the dev
server: Vite fetches modules on every change.

`bench.html` is the warm latency benchmark (`?runs=3&warmup=200`), in the real Worker.
Benchmark a production build too. The dev and preview servers send the cross-origin
isolation headers, so `performance.now()` resolves to 5 µs rather than 100 µs; a page
served without them reports most stages as 0.

Two feature sets, each with its own artifact directory:

| `--features` | Artifact | What it is |
|---|---|---|
| `word` | `training/artifacts/baseline/` | Milestone 3. Word n-grams, `C = 1.0`, frozen |
| `full` | `training/artifacts/full/` | Milestone 4. Word and char n-grams, plus structure |

`word` keeps `C = 1.0` as its default so the Milestone 3 reference artifact stays
byte-identical. It is not that model's best setting — `tune` puts it at `C = 32` —
and the tuned one is produced explicitly:

```bash
uv run python -m training.scripts.train --features word --c-value 32 \
    --out training/artifacts/word-tuned
```

The model carried forward from Milestone 5 is the full feature set on a pruned
vocabulary, also produced explicitly. `prune` ranks from `training/artifacts/full`, so
that artifact has to exist and be current first:

```bash
uv run python -m training.scripts.prune             # writes training/artifacts/pruning/
uv run python -m training.scripts.train \
    --vocabulary training/artifacts/pruning/vocab-20000.json --c-value 512 \
    --out training/artifacts/pruned
```

A pruned model is rebuilt on its vocabulary, never cut down from a larger one: IDF and
the L2 norm must cover the kept keys only, as the browser will compute them.

`export` and `parity` default to `training/artifacts/pruned`, so that artifact has to
exist first. Export is deterministic, and `parity` reads temperature and threshold from
the exported manifest.

Raw archives, the built corpus and `training/artifacts/` are gitignored. Both the
corpus build and the training run are deterministic, so the same archives reproduce
the corpus byte for byte and the same corpus reproduces the model byte for byte. A
fresh clone has to run `build_dataset` before `train`, and `train` before `evaluate`,
`predict` or `inspect`.

This section is updated as commands land — leave it accurate, never aspirational.
