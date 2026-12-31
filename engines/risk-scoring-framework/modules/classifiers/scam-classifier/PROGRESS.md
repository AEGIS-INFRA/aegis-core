# Progress

Execution log and current state for the scam classifier. A new session should be able
to read `CLAUDE.md` and this file and know exactly where the project stands.

## Current milestone

**Milestone 10 — Browser performance.**

Profile first: every stage of a classification and every phase of startup is timed,
and a repeatable benchmark reports them over the test and hard-negative texts in
Chrome. Optimize only what that measurement justifies.

## Status

In progress: instrumentation, benchmark and baseline are done. One optimization is kept,
slicing character n-grams between code point offsets, and one was measured and dropped;
see Metrics. The baseline has not been re-recorded on an idle machine since, so the
figures here are from before the optimization. **Warm latency already meets its target**: total P90 6.0–7.1 ms against
< 15 ms, and under the ~10 ms stretch. Vocabulary lookup (P90 2.8–3.2 ms) and character
n-grams (1.3–1.7 ms) are the largest stages; ONNX is 0.3 ms. **Startup is the ORT
session, not the classifier's assets**: cold P50 304–310 ms, of which session creation,
including the 14.5 MiB WASM engine, is 281–285 ms; JSON parsing and the vocabulary map
together take about 8 ms. Warm, once Chrome has cached the compiled engine, startup P50
is 89–111 ms. Milestone 9 was approved on 2026-12-09.

## Completed

### Milestone 9

- `training/src/export.py`, `training/scripts/export.py` — `export` also writes
  `model.int8.onnx` beside `model.fp32.onnx`, and writes the deployed precision a third
  time as `model.onnx`. `DEPLOYED_PRECISION = "int8"` decides which. Weights are
  symmetric int8 with one scale, max|w| / 127; the bias stays float32 and the features
  are never quantized. `modelVersion` is 0.9.0. `check_graph` accepts exactly the FP32
  and the `Cast → Mul` INT8 forms.
- `training/src/calibration.py` — `expected_calibration_error` (15 equal-width bins,
  empty bins skipped) and `fit_temperature` (bounded scalar search on log-loss through
  `logaddexp`, refusing a result at the [0.05, 20] bounds). Both take logits and
  targets only.
- `training/scripts/calibrate.py` — validation, test and hard negatives through both
  graphs in ONNX Runtime; fits T on validation logits of the deployed graph; writes it
  into `manifest.json` through `update_manifest`, which replaces fields in place and
  refuses new ones; writes the run record `calibration.json` beside it.
- `training/scripts/parity.py` — checks each graph against the float64 arithmetic it
  encodes: scikit-learn's coefficients for FP32, the dequantized weights for INT8.
- `training/scripts/browser_parity.py` — Python ORT against the Worker's path, both on
  `model.onnx`, so quantization cancels.
- `training/scripts/predict.py` — temperature and threshold from the manifest.
- The Worker, `classify.mjs` and `stage-assets.mjs` load `model.onnx`.
- Contract section 9, the architecture table, D3 in the roadmap and `CLAUDE.md` record
  the INT8 form and the `calibrate` command.

### Milestone 8

- `web/tools/stage-assets.mjs`, `npm run assets` — copies the four exported files into
  `web/public/classifier/` (gitignored), which Vite serves in dev and copies into
  `dist/`. Checks all four before copying any.
- `web/src/classifier/model.ts` — `parseManifest` (rejects any `schemaVersion` but 1
  first, then checks every field, defaulting none), `featureSpace` (counts and
  duplicate keys), and `probability` and `label` from contract section 10.
- `web/src/worker/classifier.worker.ts` — fetches the manifest, then the vocabulary,
  IDF and model; creates the session and checks `features float32 [1, N]` →
  `logit float32 [1, 1]`; posts `ready` or `startup-error`. Classifies one request at
  a time, returning feature, ONNX and total milliseconds. `onnxruntime-web` 1.31.1,
  pinned, from `onnxruntime-web/wasm`, one thread, engine served from this origin.
- `web/src/worker/protocol.ts` — `ready`, `startup-error`, `result`, `classify-error`.
  No message carries the text.
- `web/src/ui/main.ts`, `web/index.html` — startup state; label, probability and the
  three latencies. Sends the raw text; trimming only decides whether it is empty.
- `web/tools/classify.mjs` — the Worker's path under Node, files instead of fetch.
- `training/scripts/browser_parity.py` — scikit-learn against `classify.mjs`, with
  `parity`'s gates.

### Milestone 7

- `training/src/export.py`, `training/scripts/export.py` — `export` also writes
  `vocab.json` (keys in index order) and `idf.json` (float64), readable until
  Milestone 11 serializes them.
- `web/src/classifier/normalize.ts`, `wordNgrams.ts`, `charNgrams.ts` — contract
  sections 1–4, with Python's whitespace, digit and word-boundary semantics written
  out explicitly.
- `web/src/classifier/metaFeatures.ts` — the sixteen structural features of section 7.
- `web/src/classifier/featureVector.ts` — vocabulary lookup, TF-IDF, L2 over the text
  block, assembly into a `Float32Array`. All constants arrive through `FeatureSpace`.
- `web/tools/features.mjs` — runs the extractor under Node: every stage as JSONL for
  the check, or one input readably with `--text`.
- `training/scripts/feature_parity.py` — runs the corpus and fixtures through both
  sides and reports each input's first differing stage.
- `shared/fixtures/parity.jsonl` — 56 inputs, each naming the hazard it covers.
- `tsconfig.json` — `.ts` import paths, `erasableSyntaxOnly`, `verbatimModuleSyntax`,
  so Node 22 can run the modules and `tsc` rejects anything it cannot strip.

### Milestone 6

- `training/src/export.py` — builds the two-node graph by hand from `coef_` and
  `intercept_`, cast once to float32. `check_graph` runs `onnx.checker` and asserts
  exactly `MatMul → Add`, input `features [1, N]`, output `logit [1, 1]`.
  `build_manifest` fills contract section 11 from the model's metadata.
  `onnx_logits` runs a session one `[1, N]` row at a time.
- `training/scripts/export.py` — writes `model.fp32.onnx` and `manifest.json` to
  `training/artifacts/onnx/` and prints each file's size and sha256. Refuses a model
  whose pipeline and metadata disagree on feature counts.
- `training/scripts/parity.py` — scores the same Python feature vectors with
  scikit-learn (float64) and ONNX Runtime (float32) over validation, test, hard
  negatives, four probes and three edge cases, using the manifest's temperature and
  threshold. Exits non-zero on |Δp| > 1e-5, any label flip, or a test PR-AUC
  difference at four decimals.

### Milestone 5

- `training/src/model.py` — `build_pipeline(vocabulary=...)` fits on a fixed key
  list, so a pruned model is rebuilt: IDF and the L2 norm cover the kept keys only.
  `write_vocabulary`/`read_vocabulary` hold it as readable JSON with the model it was
  ranked from (contract section 5 allows this until Milestone 11).
- `training/scripts/train.py` — `--vocabulary`, recording the vocabulary's path,
  sha256, size and source in the artifact's params. Refuses `--min-df` alongside it,
  because scikit-learn silently ignores it there.
- `training/src/prune.py` — ranks text features by |coefficient| with ties broken by
  key, selects the top *k* in sorted key order, and estimates FP32 asset size.
- `training/scripts/prune.py` — the sweep. Analyzes every document once, then per
  count rebuilds the vectorizer, retrains across a `C` grid, chooses `C` on
  validation, and scores test and hard negatives at that `C` only. Writes each
  count's vocabulary and `report.txt` to `training/artifacts/pruning/`.

### Milestone 4

- `training/src/features.py` — character n-grams of sizes 3, 4 and 5 (contract
  section 4), sliding one code point at a time, and `text_features()` as the single
  entry point for a normalized string. `word_analyzer` keeps its name and its
  word-only behaviour so the Milestone 3 artifact still loads and still refits.
- `training/src/structural.py` — the sixteen structural features (contract section 7)
  on the raw string, with `STRUCTURAL_NAMES` as the single source of their order.
- `docs/inference-contract.md` — section 7 clarified in three places it could only
  have been implemented by guessing: Unicode general categories for the character
  classes, case-insensitive URL and email counting on raw text, and edge-punctuation
  stripping before the domain-like test.
- `training/src/model.py` — the assembled vector. One vectorizer over word and
  character features, so they share one vocabulary and one L2 normalization; the
  structural block unioned on after it, outside the norm, scaled by
  `metaFeatureScale`. `build_pipeline` takes a feature set, so both models come from
  one code path.
- `training/scripts/train.py` — `--features word|full`, `--meta-scale`, per-feature-set
  defaults for `C` and the output directory.
- `training/scripts/tune.py` — fits the text block once and refits only the classifier
  across a grid of `metaFeatureScale` and `C`, reporting validation metrics. This is
  where the Milestone 4 defaults come from; test is never touched.
- `training/scripts/evaluate.py` — `--against`, scoring a second model over the same
  splits and printing deltas.
- `training/scripts/inspect.py` — the signed contributions behind one prediction, and
  the per-block summary that showed `metaFeatureScale` does not do what it looks like.

### Milestone 3

- `training/src/normalize.py` — the canonical implementation of inference-contract
  section 1, and the **single source of truth for the placeholder regexes**. NFKC,
  casefold, then the ordered placeholder rules, then whitespace collapse. Milestone 7
  transliterates this file to TypeScript against a proving fixture; it is not
  re-derived there.
- `training/src/features.py` — contract sections 2 and 3: `\w+` tokenization and word
  unigrams and bigrams, namespaced `w1:` and `w2:` so the character n-grams of
  Milestone 4 cannot collide with them.
- `training/src/model.py` — the pipeline. `TfidfVectorizer` pinned to the settings
  contract section 6 fixes (raw-count TF, smoothed IDF, L2), `LogisticRegression` with
  lbfgs, plus `TrainingMetadata`, save/load, the corpus digest, and the length-only
  control.
- `training/src/evaluate.py` — the metrics of `docs/metrics.md` section 2, and the
  three tables. Every function takes the threshold explicitly; nothing defaults to 0.5
  silently.
- `training/scripts/train.py` — fits on `train` only and writes the model beside the
  corpus digest and split fingerprints that produced it. Validation and test are never
  touched.
- `training/scripts/evaluate.py` — threshold-free metrics, metrics at a threshold, the
  hard-negative FPR against its target, and the length-only comparison. Exits 1 when
  the model was fitted on a different corpus than the one on disk.
- `training/scripts/predict.py` — classifies arguments or stdin line by line.
  `--json --explain` prints `normText` beside the probability, so a Milestone 7 parity
  failure points at either normalization or the model rather than leaving both suspect.

### Milestone 2

- `training/src/dataset.py` — the schema (`id, text, label, source, category, split`),
  JSONL reader and writer, and `validate()`. JSONL rather than CSV so raw text survives
  storage byte for byte; structural features are measured on the raw string.
- `training/src/splits.py` — split assignment from a SHA-256 of the message content,
  duplicate collapse, label-conflict detection, leakage detection, and per-split
  fingerprints.
- `training/src/sources/` — loaders for four public corpora, archives pinned by SHA-256.
- `training/scripts/download_sources.py` — fetches the raw archives, verifies digests.
- `training/scripts/build_dataset.py` — loads, checks conflicts, collapses duplicates,
  assigns splits, validates, writes `training/data/corpus.jsonl`.
- `training/scripts/dataset_report.py` and `training/src/report.py` — the acceptance
  check. Exits non-zero when the corpus is unfit to train on.
- `.gitattributes` pinning `*.jsonl` to LF, and `.gitignore` entries for the raw
  archives and the generated corpus.

### Milestone 1

- `pyproject.toml` — Python 3.12+, uv-managed, with numpy, scipy, pandas,
  scikit-learn, onnx, and onnxruntime. Marked `package = false`; nothing is published,
  scripts run as `python -m training.scripts.<name>`.
- `training/` package skeleton — `src/` for the importable library, `scripts/` for thin
  CLI entry points, `data/` for source datasets and frozen splits. No logic yet.
- Project `.gitignore` adding only what the repository root misses (`.venv/`,
  `training/artifacts/`).
- Web workspace — `package.json`, `tsconfig.json`, `vite.config.ts`. Vite 8 and
  TypeScript, no ONNX Runtime until it is needed.
- `web/index.html` and `web/src/ui/main.ts` — minimal page with a textarea and a
  result area.
- `web/src/worker/protocol.ts` and `web/src/worker/classifier.worker.ts` — the Worker
  message contract and a placeholder classifier returning a fixed result.
- `README.md`, and the `Commands` section of `CLAUDE.md`.

### Milestone 0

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

### Milestone 9

| Check | Result |
|---|---|
| FP32 against INT8, test | PR-AUC 0.9892 / 0.9892, ROC-AUC 0.9954 / 0.9953; precision 0.9744, recall 0.9453, FPR 0.72% for both |
| FP32 against INT8, validation | identical: PR-AUC 0.9959, precision 0.9892, recall 0.9581, FPR 0.28% |
| Label flips at logit 0 | 0 on validation, 0 on test, 2 of 249 on hard negatives (FPR 60.64% → 61.45%) |
| Sizes | `model.fp32.onnx` 78.4 KiB, byte-identical to Milestone 6; `model.int8.onnx` 19.9 KiB |
| ECE, validation / test | FP32 0.0089 / 0.0137; INT8 before 0.0095 / 0.0134; INT8 after 0.0069 / 0.0096 |
| Calibration code | a four-row hand case gives 0.2; perfectly calibrated synthetic data gives 0.0019 on 200,000 rows; logits scaled by 0.5, 1 and 2.5 fit T = 0.5009, 1.0017, 2.5043; constant logits are refused at the bound |
| Reproducible | a second `calibrate` run fits T = 1.325384 again |
| Graph parity | `parity` passes: FP32 max \|Δp\| 1.95e-06, INT8 max \|Δp\| 2.57e-06, test PR-AUC equal on both sides |
| Graph parity can fail | `W_scale` scaled by 1.001 in a copy of `model.int8.onnx` fails it: max \|Δp\| 3.77e-03, one hard-negative flip |
| End-to-end parity | `browser_parity` passes on `model.onnx`: max \|Δp\| 8.16e-07, 0 flips, test PR-AUC 0.989152 on both sides |
| End-to-end parity can fail | the logit scaled by 1.001 in `model.ts` fails it at \|Δp\| 2.24e-04 |
| Page loads the deployed graph | headless Chrome, production build: startup fetched `model.onnx`, not `model.fp32.onnx`; status "Model 0.9.0" |
| Page matches the Worker's path | suspended-account probe 0.2068 on the page and in `classify.mjs`; padded with spaces, 0.2210 in both. `predict` gives 0.2031 and 0.2170: it scores with FP32 |
| Privacy | no request while classifying, nine at startup, all to this origin |
| Nothing regressed | typecheck, `npm run assets` and `npm run build` clean |

### Milestone 8

| Check | Result |
|---|---|
| End-to-end parity | `browser_parity` passes on 2,114 inputs: max \|Δp\| 2.70e-06, max \|Δlogit\| 2.64e-05, 0 flips, test PR-AUC 0.989194 on both sides |
| The check can fail | scaling the logit by 1.001 in `model.ts` fails it at \|Δp\| 2.26e-04 |
| Browser matches Python | in Chrome, production build: a suspended-account phish 0.9655 on the page and in `predict`; padded with spaces, 0.9695 in both |
| Privacy: no request after startup | `dist/` served by a logging server: eight requests at startup (page, two scripts, four assets, WASM engine) plus the browser's favicon, none with a body; none while three texts were classified |
| Privacy: works offline | server stopped after startup; the page still classified, 0.2773 for the parcel-fee probe |
| No CDN | the only URL in the built Worker is a documentation link in an ORT error message |
| Unknown schema rejected | `schemaVersion: 2` in `dist/classifier/manifest.json` stops startup: "schemaVersion 2 is not implemented; this runtime implements 1" |
| Manifest validation | nine malformed manifests, a short vocabulary and a duplicate key each rejected with a message naming the field |
| Nothing regressed | `npm run check` and `npm run build` clean |

To repeat the privacy check by hand in DevTools:

1. `npm run assets && npm run build && npm run preview`, open the page, open DevTools →
   Network with "Preserve log" on, and reload.
2. Wait for "Ready". Every request so far is to this origin: the page, the page
   script, the Worker script, the four files under `/classifier/` and the `.wasm`
   engine.
3. Clear the log, then type and paste several messages. The log stays empty.
4. Set throttling to "Offline" and classify again. Results still appear.

### Milestone 7

| Check | Result |
|---|---|
| Feature parity | `feature_parity` passes: 9,259 of 9,259 inputs identical at every stage — 9,203 corpus rows across all four splits, 56 fixtures |
| Values | text values bit-identical (max \|Δ\| 0.0); structural max \|Δ\| 1.8e-15 against a 1e-12 tolerance |
| Vector length | 20,016 for every input, asserted against `features.total` inside `featureVector` |
| Fixtures guard each fix | undoing each TypeScript fix fails at least one fixture at the expected stage — table below |
| Vocabulary and IDF export | 20,000 keys at their original indices, IDF bit-identical on read-back; two exports byte-identical; graph and manifest hashes unchanged |
| Inspection | `features.mjs --text` on the worked example matches Python's normText, tokens and structural values |
| Nothing regressed | ONNX `parity` still passes; `npm run check` and `npm run build` clean |

Code-point sweep, Python 3.13.14 (Unicode 15.1) against Node 22.20.0 (Unicode 16.0),
over every code point both versions assign:

| Property | Differences | Resolution |
|---|---|---|
| `\w` vs `[\p{L}\p{N}_]` | 0 | none needed |
| `\d` vs `\p{Nd}` | 0 | `\p{Nd}` used; JavaScript's `\d` is ASCII-only |
| `str.lower()` vs `toLowerCase()`, per code point | 0 | none needed; final sigma covered by a fixture |
| NFKC, per code point | 0 | none needed |
| General category | 1 (U+1171E, Mn → Mc) | neither category is counted |
| `\s` / `str.split()` | 6: U+001C–U+001F, U+0085 Python-only; U+FEFF JavaScript-only | `PY_WHITESPACE` |
| `[a-z]` under ignore-case | 2: U+0130, U+0131 Python-only | added to each range in the ignore-case patterns |
| `\b` | ASCII-only in JavaScript | exact two-sided definition |

Mutation check, fixtures only, each fix undone in turn:

| Fix undone | Fixtures that fail |
|---|---|
| Python whitespace in normalization | `c0-separators`, `next-line`, `byte-order-mark` (normText) |
| Python whitespace in the structural split | the same three (structural) |
| `\p{Nd}` → `\d` | `arabic-indic-digits`, `devanagari-money` |
| U+0130/U+0131 under ignore-case | `ignorecase-i-email`, `ignorecase-i-domain` |
| exact `\b` → JavaScript `\b` | `devanagari-money`, `money-word-boundary` |
| exact `\b` → "not followed by a word character" | `money-trailing-comma` |

### Milestone 6

| Check | Result |
|---|---|
| Graph is the contract's | `onnx.checker` full check passes; nodes are exactly `MatMul`, `Add`; `features [1, 20016]` → `logit [1, 1]`; opset 17, IR 8 |
| Deterministic | two exports give identical bytes: `model.fp32.onnx` sha256 `a750f6f3…def1a81`, `manifest.json` sha256 `72c0a619…601f7` |
| Manifest matches the model | `features` 20,000 + 16 = 20,016, checked against the loaded pipeline before export; n-gram sizes and `metaFeatureScale` 0.1 copied from fit-time metadata |
| Parity | `parity` passes: max \|Δp\| 2.38e-06 against a 1e-05 tolerance, 0 label flips, test PR-AUC 0.989194 on both sides |
| Flips are out of reach | the closest row sits 3.1e-03 from the threshold, about 1,300x the largest \|Δp\| |
| Edge cases | empty, whitespace-only and all-OOV inputs have zero active text features and still score within tolerance |
| Source model unchanged | `pruned/model.joblib` still sha256 `97ecf9d1…02a015e` |
| Nothing regressed | `dataset_report` exits 0, `npm run check` clean |

`parity` output, ONNX Runtime 1.29.0, onnx 1.22.0:

| Group | Rows | max \|Δlogit\| | p99 \|Δlogit\| | max \|Δp\| | Flips |
|---|---|---|---|---|---|
| validation | 903 | 2.641e-05 | 1.567e-05 | 1.843e-06 | 0 |
| test | 899 | 2.627e-05 | 1.386e-05 | 1.418e-06 | 0 |
| hard_negative | 249 | 1.499e-05 | 1.283e-05 | 2.375e-06 | 0 |
| probes | 4 | 5.658e-06 | 5.621e-06 | 1.608e-07 | 0 |
| edge cases | 3 | 8.488e-07 | 8.459e-07 | 3.199e-11 | 0 |

The differences are float32 rounding of the weights and features, and they are
insignificant: the largest moves a probability in its sixth decimal place.

### Milestone 5

| Check | Result |
|---|---|
| Rebuild, not truncate | fixed vocabulary: index equals list position, row norm 1.0 over kept keys, all-OOV row is zero |
| Baseline is untouched | `--features word` still refits byte-identically, sha256 `5c19c4d0…18d4cc` |
| Ranking | all 793,289 keys ranked; identical across calls; one magnitude tie at the 20k boundary broken by key |
| Deterministic | `vocab-20000.json` identical across two sweeps, sha256 `d32bd322…61485`; the pruned model refits byte-identically, sha256 `97ecf9d1…02a015e` |
| Sweep equals `train` | `train --vocabulary vocab-20000.json --c-value 512` reproduces the sweep's 0.9959 / 0.9892 / 60.64% exactly |
| `C` grid brackets every count | 8–128 put five counts on its top edge; widened to 16–512, and 1024/2048 were tried on the two counts still at 512 and not preferred |
| Test kept out of the choice | `C` and count chosen on validation; test scored at the chosen `C` only |
| Nothing regressed | `dataset_report` exits 0, `npm run check` clean |

The sweep, `C` chosen per count on validation from 16–512, metaFeatureScale 0.1,
threshold 0.5. Size is key bytes plus FP32 IDF and weight per feature, an estimate for
comparing rows and not the asset budget:

| Text keys | `C` | Val PR-AUC | Test PR-AUC | Hard-neg FPR | Est. KiB |
|---|---|---|---|---|---|
| 793,289 (unpruned) | 64 | 0.9938 | 0.9853 | 62.25% | 14,726 |
| 50,000 | 128 | **0.9959** | 0.9890 | 59.04% | 838 |
| 40,000 | 128 | 0.9956 | 0.9876 | 59.04% | 667 |
| 30,000 | 128 | 0.9956 | 0.9872 | 61.04% | 497 |
| 25,000 | 512 | 0.9955 | 0.9868 | 63.05% | 412 |
| **20,000** | 512 | **0.9959** | 0.9892 | 60.64% | **329** |
| 15,000 | 256 | 0.9955 | 0.9901 | 60.24% | 246 |
| 10,000 | 64 | 0.9948 | 0.9888 | 62.25% | 163 |
| 265,801 (word-tuned) | 32 | 0.9963 | 0.9881 | 62.65% | 6,000 |

### Milestone 4

| Check | Result |
|---|---|
| Character n-grams | contract section 4 window, padding and code-point stepping verified, including an astral emoji |
| Structural features | sixteen zeros on empty input; `Nd`, `Lu/Ll/Lt`, `P*`, `Sc` classes; `$` is currency not punctuation |
| Baseline is untouched | `--features word` still refits byte-identically, sha256 `5c19c4d0…18d4cc` |
| `train --features full` | 793,289 text + 16 structural = 793,305 features |
| `tune` | 21 fits across scale and `C` on validation; test never loaded |
| `evaluate --against` | deltas split by split, feature counts read from the pipelines |
| `inspect` | contributions and block summary; exits 2 on a missing model |
| Nothing regressed | `dataset_report` exits 0, `npm run check` clean |

Validation, at each feature set's best setting:

| Model | Setting | PR-AUC | Recall | FPR | Hard-neg FPR |
|---|---|---|---|---|---|
| word | `C = 32` | **0.9963** | 0.9476 | 0.14% | 62.65% |
| full | scale 0.1, `C = 64` | 0.9938 | 0.9319 | 0.14% | 62.25% |
| full, structure off | scale 0.0, `C = 64` | 0.9937 | 0.9215 | 0.14% | 63.86% |

Test, for the two artifacts that were kept:

| Model | PR-AUC | ROC-AUC | Precision | Recall | FPR |
|---|---|---|---|---|---|
| baseline (Milestone 3, `C = 1`) | 0.9788 | 0.9938 | 0.9943 | 0.8706 | 0.14% |
| word-tuned (`C = 32`) | 0.9881 | 0.9961 | 0.9845 | 0.9502 | 0.43% |
| full (scale 0.1, `C = 64`) | 0.9853 | 0.9949 | 0.9947 | 0.9403 | 0.14% |

### Milestone 3

| Check | Result |
|---|---|
| `train` | 7,152 rows, 1,572 scam, 265,801 features, 14.7 s |
| Retraining is reproducible | same corpus refits byte-identical, sha256 `5c19c4d0…18d4cc` |
| `evaluate` | test PR-AUC 0.9788, ROC-AUC 0.9938; validation 0.9894, 0.9962 |
| At threshold 0.500 | test precision 0.9943, recall 0.8706, F1 0.9284, FPR 0.14% |
| Length-only control | test PR-AUC 0.4392 against the baseline's 0.9788, +0.5396 |
| Hard-negative FPR | 54.62% against a < 3% target — **misses**, see Known issues |
| `predict` | arguments, stdin line by line, and `--json --explain` all classify |
| Stale model | evaluate against a different corpus exits 1 and prints both digests |
| Missing corpus or model | exits 2 with the command that produces it |
| Nothing regressed | `dataset_report` exits 0, `npm run check` clean |

Baseline as fitted:

| Split | Rows | Scam | PR-AUC | ROC-AUC |
|---|---|---|---|---|
| validation | 903 | 191 | 0.9894 | 0.9962 |
| test | 899 | 201 | 0.9788 | 0.9938 |

### Milestone 2

| Check | Result |
|---|---|
| `download_sources` | four archives fetched, all SHA-256 digests match |
| `build_dataset` | 9,724 rows loaded, 521 duplicates collapsed, 9,203 written (7,279,520 bytes) |
| `dataset_report` | prints split, label, source, hard-negative and length tables; exit 0 |
| Splits are stable | rebuild byte-identical, sha256 `ab747a09…b090d1` |
| Line endings | no CRLF in `corpus.jsonl`, on Windows |
| No leakage | zero texts in more than one split, zero label conflicts, zero duplicates |
| Report gates | on a deliberately broken corpus all three integrity checks fire, exit 1 |
| Missing corpus | exits 2 with a pointer to `build_dataset` |
| Nothing regressed | `npm run typecheck` and `npm run build` still clean |

Corpus as built:

| Split | Rows | Scam % |
|---|---|---|
| train | 7,152 | 22.0% |
| validation | 903 | 21.2% |
| test | 899 | 22.4% |
| hard_negative | 249 | 0.0% |

### Milestone 1

| Check | Result |
|---|---|
| `uv sync` | resolved and installed 18 packages into `.venv` |
| `uv run python -c "import numpy, scipy, pandas, sklearn, onnx, onnxruntime, training, ..."` | all import — Python 3.13.14, numpy 2.5.2, scipy 1.18.1, pandas 3.0.5, scikit-learn 1.9.0, onnx 1.22.0, onnxruntime 1.29.0 |
| `npm run typecheck` | clean |
| `npm run build` | built in 150 ms — `index.html` 1.66 kB, page chunk 1.41 kB, worker chunk 0.18 kB |
| `npm audit` | 0 vulnerabilities |
| `npm run dev` → `http://localhost:5173/` | serves page, UI module, and worker module (HTTP 200) |
| Browser: type text into the page | Worker responds; page renders `label: legitimate`, `probability: 0.500`, `total: 0.00 ms` |

The browser check was run in Chrome against the dev server. This is the milestone
acceptance criterion and it passes.

### Milestone 0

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

### Milestone 10

- **Character n-grams are sliced between code point offsets.** Mean total latency fell
  about 15% and P90 about 18% against the baseline, compared side by side.
- **N-grams are still collected into arrays, then looked up.** Counting each one through
  a visitor as it was made passed both parity checks but was no faster, and it folded
  vocabulary lookup into the n-gram stages. Dropped. Both forms build and look up the
  same strings; the array was not the cost.

### Milestone 9

- **`Cast → Mul`, not `DequantizeLinear`.** ONNX Runtime keeps `DequantizeLinear` out
  of constant folding and, from its extended optimization level up, fuses it with the
  MatMul into `MatMulNBits`, which quantizes the features too: 9.5e-02 max |Δlogit| in
  Python ORT against 6.7e-06 in ORT Web, which does not fuse. The temperature would
  have been fitted on numbers the browser never produces. `Cast → Mul` on initializers
  folds to a float32 W in every runtime: 9.5e-06 and 1.1e-05.
- **One scale for all weights.** Text and structural weights peak at 20.7 and 19.8, so
  a per-block scale would buy precision for neither.
- **INT8 ships.** It ties FP32 on validation and test at a quarter of the size; the two
  hard-negative flips are inside a failure Milestone 12 owns either way.
- **The temperature is fitted on the deployed graph (D6),** from raw logits, so a
  second run reproduces it exactly. Export writes 1.0 and `calibrate` replaces it, so
  the order is export, then calibrate.
- **`model.onnx` is a copy of the deployed precision.** Nothing downstream knows which
  precision ships; `DEPLOYED_PRECISION` decides.
- **Parity measures drift, not quantization.** Each graph is compared with its own
  float64 arithmetic; `calibrate` reports what quantization costs.
- **`predict` still scores with the FP32 pipeline.** Its probability differs from INT8
  by a median of 4.4e-06, p99 0.012, max 0.022 on validation, test and hard negatives.
- **The threshold stays 0.5.** Choosing the operating point moves to Milestone 12,
  where hard negatives decide it.
- **The page check ran in headless Chrome over the DevTools protocol.** The extension
  was not connected; a Node script with the built-in `WebSocket` drove the page and
  logged every request, Worker included, with no new dependency.

### Milestone 8

- **Assets are staged by copying, as JSON.** `vocab.json` and `idf.json` are what
  Milestone 7 already reads; contract section 5 allows them until Milestone 11 fixes
  the binary formats. Staged, the four files are 682.9 KiB, over the 500 KiB budget
  until then.
- **`onnxruntime-web/wasm`, pinned exactly, one thread.** The WASM-only build leaves
  out WebGPU and WebGL. Multi-threaded WASM needs cross-origin isolation, and one dot
  product does not need threads.
- **The engine comes from this origin, set explicitly.** It is imported with `?url` so
  Vite emits it as a build asset, and `wasmPaths` points at it. Nothing relies on
  ORT's own resolution, which is where a CDN fallback could come in.
- **The manifest is fetched first.** An unimplemented `schemaVersion` stops startup
  before the vocabulary or model is interpreted under the wrong contract.
- **`model.ts` stays pure; the session lives in the Worker.** `classify.mjs` repeats the
  ten lines of glue between them rather than bringing ORT into `classifier/`.
- **`wordNgrams` must be exactly `[1, 2]`.** `wordNgrams.ts` builds those sizes and no
  others, so a manifest asking for anything else is rejected rather than ignored.
- **Requests queue one at a time, uncoalesced.** Correctness first; dropping stale
  queued requests is a latency change for Milestone 10 to measure.
- **The privacy check is a logging server and a stopped server, not Playwright.**
  Chrome's per-tab network log does not show a Worker's fetches; a server that logs
  every request does, without a new dependency. The DevTools steps above repeat it.

### Milestone 7

- **TypeScript changes to match Python, never the reverse.** Python is canonical (D2),
  and changing it would change the feature space. Every divergence was fixed by
  spelling out in TypeScript what the Python shorthand means.
- **Divergences were found by sweeping code points, not by guessing fixtures.**
  Comparing both languages' properties over all 1.1M code points named the four real
  differences up front; fixtures were then written for each.
- **`\b` is written as a word character on exactly one side.** The first version,
  "not followed by a word character", passed all fixtures and failed 44 corpus rows:
  an amount like `£500,` makes Python backtrack to keep the comma. Running the whole
  corpus, not only fixtures, is what caught it.
- **Fixtures are inputs only.** Python is computed live from the fitted pipeline, so
  there is one source of truth and no expected values to go stale. The file is ASCII
  JSON so no line or space character can hide in it.
- **No new dependencies.** Node 22 strips types from the `.ts` modules directly. The
  tool is plain `.mjs`, so it needs no `@types/node` and the `tsconfig` lib list is
  untouched.
- **Float64 throughout, float32 once at the end.** IDF ships as float64 JSON for now;
  narrowing it is Milestone 11's change, to be measured then.
- **The parity check runs the whole corpus, ~50 s.** Fast enough to run on every change
  to feature code.

### Milestone 6

- **The graph is built by hand, not converted.** skl2onnx exports the whole pipeline
  plus a probability output and ZipMap, which D3 keeps out of the graph. Two nodes
  from `coef_` and `intercept_` are simpler than stripping a converted graph, and need
  no new dependency.
- **Opset 17, IR 8, pinned.** ONNX Runtime Web is not installed until Milestone 8, so
  the choice is for compatibility: the onnx package would otherwise stamp its latest
  IR, which older runtimes refuse.
- **Batch dimension fixed at 1**, as contract section 9 states, and `parity` calls the
  session one row at a time to match. A dynamic batch would be convenient for Python
  and is not what the browser runs.
- **The package is not committed.** It goes to the gitignored `training/artifacts/onnx/`
  like every other intermediate; the versioned package under `artifacts/classifier/`
  is Milestone 13. Export is deterministic, so the recorded sha256 makes it checkable.
- **`modelVersion` is `0.6.0`, `schemaVersion` 1.** Pre-release until a production
  package exists. `temperature` 1.0 and `threshold` 0.5 are placeholders that
  Milestone 9 replaces.
- **The tolerance is |Δp| ≤ 1e-5.** float32 holds about seven significant digits; a
  gap larger than that would mean a wrong weight or index, not rounding.
- **The four probes are rewritten, not recovered.** Milestone 4 recorded the probes'
  scores but not their text. The new ones are the same four kinds of message, so their
  scores differ: the parcel-fee probe scores 0.513 here against the 0.04 recorded
  then. They exist to put mid-range probabilities in the parity check, not to
  re-measure quality.

### Milestone 5

- **20,000 text keys is the knee.** It ties the best validation PR-AUC in the sweep
  (50k, 0.9959) at 39% of its size. Below it validation falls — 0.9955 at 15k, 0.9948
  at 10k. Above it, validation is flat to within 0.0005 while size grows 2.5x. The
  roadmap's 20,000 hypothesis survived; it was not assumed.
- **Chosen on validation, not test.** On test, 15k is best (0.9901), but the test
  spread across 10k–50k is about ±0.001 with no trend, which is noise at 899 rows.
- **Importance is plain |coefficient|** from the Milestone 4 full model. The text block
  is one L2-normalized space, so its coefficients share a scale. Weighting by feature
  spread, to demote the 442,258 features seen in a single training document, was the
  alternative; it was not needed, since plain ranking already beats the unpruned model
  at every count.
- **`C` is re-chosen per count; `metaFeatureScale` is held at 0.1.** Fewer features
  want much less regularization — the pruned optimum is 512 against the unpruned 64.
  Re-tuning the scale too would double the sweep, and Milestone 12 tunes it against the
  shipped artifact.
- **Vocabulary order is sorted key order**, as the unpruned vectorizer assigns it, not
  rank order. Indices then depend on which keys were kept, not on how close two keys'
  weights were.
- **The pruned artifact is produced explicitly**, like `word-tuned`, and no default
  changed. `train --features full` still fits the Milestone 4 model, which is the model
  the ranking is read from.

### Milestone 4

- **Word and character features share one vectorizer.** Contract section 6.3 applies
  L2 across the whole text block. Two vectorizers behind a `FeatureUnion` would
  normalize each block to unit length separately and produce a model the browser
  cannot reproduce, with metrics that look perfectly healthy.
- **The structural block is unioned on after the vectorizer**, which is what keeps it
  outside the norm, and union order fixes the section 8 index layout.
- **`C` is tuned per feature set, and the word default is frozen at 1.0 anyway.** The
  Milestone 3 artifact *is* the word model at `C = 1.0`; moving that default would
  redefine the reference every later milestone is compared against. The tuned word
  model is a separate artifact produced with an explicit flag.
- **Both models are compared at their own best settings.** Comparing a tuned feature
  set against an untuned one measures the tuning. This is what changed the Milestone 4
  result: at `C = 1.0` the full system looked 0.0188 worse, and most of that was the
  regularization handicap of a three-times-larger feature space.
- **Character n-grams stay, despite not paying for themselves here.** They are contract
  section 4, so removing them is a `schemaVersion` change and a contract edit, and this
  corpus is 2002–2003 mail where the obfuscation they exist to catch is rare. Keeping
  a feature that does not help *on this corpus* is a different thing from keeping one
  that does not help. **Confirmed by the project owner on 2026-09-24**, so the feature
  space is settled and Milestone 5 prunes all 793,289 text features. If pruning does
  not close the 0.0028 gap against the word model, the question comes back with better
  evidence than a 2002 corpus.
- **Milestone 4's artifact is kept at scale 0.1 and `C = 64`** even though the word
  model scores better, because Milestones 5 to 11 are specified against the full
  feature space and pruning has not run yet.

### Milestone 3

- **The placeholder regexes live in `normalize.py` and nowhere else.** The contract
  describes them by intent rather than writing them out, so this file is their
  definition. Milestone 7 transliterates it against a proving fixture instead of
  re-deriving the rules from prose.
- **URLs are consumed before emails, and specific rules before the generic number
  rule.** Otherwise a URL's host is read as an email domain, and any amount or phone
  number is eaten by the number rule before its own rule can see it.
- **lbfgs, not liblinear.** liblinear's dual solver varies run to run. A baseline that
  cannot be refit byte for byte is not a reference, so reproducibility outranks the
  small speed difference at this size.
- **`C = 1.0` and `min_df = 1` are scikit-learn defaults, left alone deliberately.**
  A quietly tuned baseline is not a baseline. Tuning belongs to Milestone 4 and later,
  where it can be measured against this number.
- **Train fits on `train` only.** Validation and test are untouched here, and threshold
  selection and calibration are Milestone 9's. 0.5 is a reporting convention in these
  tables, not a chosen operating point.
- **The model records the corpus digest and split fingerprints that produced it**, and
  evaluate refuses to run when they disagree with the corpus on disk. A stale metric
  reported as a current one is the failure this exists to prevent.
- **Every metric is reported beside a length-only control.** Known issues flagged that
  length separates the classes in this corpus; a baseline that beats the control by a
  wide margin is evidence it learned something else, and the comparison ships in the
  command rather than living in a notebook.
- **The model is not committed.** `training/artifacts/` is gitignored, like the corpus:
  10 MB, deterministic from inputs already in the tree.

### Milestone 2

- **Splits come from a content hash, not a seeded shuffle.** A seed is stable only
  while the input set is unchanged; adding rows reassigns unrelated ones and silently
  invalidates every metric compared across the change. Hashing content means adding
  data never moves an existing row, and duplicates cannot straddle train and test.
  Buckets are 0–79 train, 80–89 validation, 90–99 test.
- **The dedup key is not the inference contract's normalization.** That pipeline is
  `schemaVersion`-versioned and arrives in Milestone 3; binding split assignment to it
  would reshuffle the whole corpus on every future contract change. The dedup key is a
  frozen, deliberately dumb canonicalization: collapse whitespace, casefold.
- **JSONL, not CSV.** Structural features are computed on the raw string, so text must
  round-trip exactly. CSV quoting of embedded newlines corrupts in practice.
- **Downloading is a separate command from building.** Builds never touch the network,
  so the same raw archives always produce the same corpus.
- **The corpus is not committed.** It is a deterministic intermediate, and the artifact
  rules keep generated files out of the tree. Raw archives are gitignored too.
- **Email keeps only Subject and body**, capped at 4,000 characters. Headers are
  routing metadata; a classifier trained on them would learn 2002 mail infrastructure.
  The cap stops one newsletter outweighing forty texts.
- **`hard_ham` is the hard-negative set.** Upstream selected it as legitimate mail that
  resembles spam, which is what `docs/metrics.md` section 3 asks for — real messages
  rather than invented ones. Membership is a property of the source, not of a row.
- **`category` records the medium (`sms`, `email`), not a harm taxonomy.** None exists
  yet; Milestone 12 builds one from real failures rather than guesses frozen in now.
- **Commit prefix switched to `[risk-scoring]`** from `[risk_scoring]`, at the project
  owner's request. Approved Milestone 0 and 1 commits keep the forms they shipped with.

### Milestone 1

- **Not wired into the root build.** Root `workspaces` is `packages/*`, `engines/*`,
  which does not match this nested path, and root `tsconfig.json` references only
  `packages/*` — `ad-creative-extractor` is already excluded. Staying self-contained
  follows existing precedent rather than inventing one. `npm install` runs here.
- **Vite 8, not Vite 5.** Vite 5 pulls an esbuild version with a dev-server advisory
  (GHSA-67mh-4wv8-2f99). Upgrading cleared it: `npm audit` reports 0 vulnerabilities.
- **`uv` + `pyproject.toml`, not `requirements.txt`.** The repository's only other
  Python (`promotion-test-corpus/generator/`) uses `requirements.txt`, but that is a
  script folder; this is a real training package and the project spec prefers uv.
- **Worker scope typed locally.** TypeScript's `DOM` and `WebWorker` libs cannot both
  be enabled, so `classifier.worker.ts` declares the narrow interface it uses instead.
  This is stricter than the real global — `postMessage` only accepts a response.
- **Requests carry an id.** Typing fires many requests and `postMessage` gives no
  ordering guarantee, so the page ignores responses that are not the newest request.
- **Commit prefix.** This project prefixes every commit with
  `[risk_scoring][classifiers][scam]`. Milestone 0's commits predate the convention
  and were not rewritten.

### Milestone 0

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

- **The extractor depends on the runtime's Unicode version.** Python 3.13 implements
  Unicode 15.1 and Node 22 implements 16.0; 5,185 code points assigned in 16.0 are
  unassigned to Python, so they tokenize and categorize differently. None occur in the
  corpus or fixtures. Browsers ship their own versions, so the same drift will exist in
  production. The training side would have to move with them, or text could be
  restricted to a pinned version; neither is needed while the characters are this rare.
- **Medium is correlated with label, and length separates the classes.** 67.3% of scam
  rows are email against 37.6% of legitimate ones, and median length is 61 characters
  for SMS against 993 for email — so scam sits at p50 718 characters and legitimate at
  p50 107. A Milestone 3 baseline could score well by learning "long" rather than
  "scam". **Answered at Milestone 3**: the length-only control reaches 0.4392 PR-AUC on
  test against the baseline's 0.9788, so the baseline is not a length detector. The
  correlation is still in the corpus, so every later model ships the same comparison.
- **The hard-negative set is entirely email**, while 56% of training rows are SMS, so
  hard-negative FPR currently measures medium shift as much as hard-negative
  difficulty. Accepted deliberately — real hard negatives beat invented ones — but
  Milestone 12 should add SMS-medium hard negatives.
- **Pruned, the full feature system ties word n-grams alone; it does not beat them.**
  Unpruned at Milestone 4 it was behind, 0.9938 validation PR-AUC against 0.9963.
  Pruning to 20,000 keys recovers most of that, to 0.9959 validation and 0.9892 test
  against the word model's 0.9963 and 0.9881, so the Milestone 4 loss was overfitting
  793,289 features to 7,152 documents. What remains is a tie, not a win: character
  n-grams buy a 13x smaller vocabulary than word-tuned's 265,801 keys rather than
  better quality. The corpus caveat below may hide where they would help.
- **`metaFeatureScale` does not rebalance the blocks.** Dropping it from 1.0 to 0.1
  divided every structural value by ten and the fitted weights grew by ten to match:
  `charLength` went from weight +2.25 to +10.29, and the structural block still
  contributes |sum| 11.00 against 4.92 for all 793,289 text features on a typical
  message. Under L2 the classifier undoes the scale at a small penalty cost, so the
  knob shifts where the regularization burden falls rather than reweighting the
  blocks. Contract section 7 calls it "the only knob for rebalancing text against
  structure", which overstates it. Milestone 12 should not expect much from it.
- **Both models miss present-day phishing.** Four hand-written probes: only
  "Congratulations! You have won a FREE prize" is caught (0.99). A suspended-account
  phish scores 0.42 on the tuned word model and 0.14 on full, a parcel-fee scam 0.09
  and 0.04, and a "Hi mum, this is my new number" scam 0.02 and 0.04. Both models
  recognise 2002 spam, which is what they were trained on. This is the corpus issue
  below, demonstrated rather than asserted, and it is the strongest argument that the
  headline PR-AUC is not a measure of production quality.
- **Tuning for PR-AUC makes hard negatives worse.** The word model goes from 54.62%
  hard-negative FPR at `C = 1` to 62.65% at `C = 32` while validation PR-AUC rises
  from 0.9894 to 0.9963. No setting in the 21-point sweep put hard-negative FPR below
  50%. The two objectives are in tension on this corpus, which matters before anyone
  tries to fix hard negatives by tuning.
- **Hard-negative FPR is 54.62% against a < 3% target.** The baseline is word n-grams
  and nothing else, and SpamAssassin `hard_ham` is commercial mail that reads like
  spam, so more than half of it trips the classifier at 0.5. This is the baseline's
  headline weakness and the number Milestones 4 and 12 have to move: structural
  features first, then a deliberate hard-negative pass. It is reported, not gated, and
  it does not block Milestone 3. **At Milestone 9** the deployed INT8 model is at
  61.45%, and calibration does not help: mean probability on hard negatives is 0.6188
  before the temperature and 0.6149 after. The model is confidently wrong there, not
  miscalibrated.
- **Recall was 87.1% at threshold 0.5** for the baseline; the deployed model is at
  94.5% with 97.4% precision. The threshold is still a reporting convention. Milestone
  9 left it at 0.5, and Milestone 12 picks the operating point, because hard negatives
  should decide it.
- **SpamAssassin mail is from 2002–2003.** Vocabulary, formatting and scam tactics have
  moved on. Fine for establishing a baseline; not evidence about present-day scams.
- **Corpus reproducibility depends on upstream availability.** Archives are pinned by
  SHA-256, which detects a change but cannot recover data if a host disappears.
- **Cold startup is about 305 ms against a < 200 ms target, and it is ORT's.** Broken
  down at Milestone 10: session creation is 281–285 ms of the 304–310 ms cold P50, and
  everything the classifier owns — manifest, fetch, JSON parse, vocabulary map, IDF
  check — is about 22 ms together. Milestone 11's binary formats can save at most part
  of that 22 ms; the target needs the engine itself to start faster, or to be cached.
  Session creation covers the engine's download and compilation, which ORT does not
  expose separately.
- **Warm startup depends on Chrome's cache of the compiled engine.** Once it is cached
  startup P50 is 89–111 ms. It is written only some seconds after a load — warm loads
  straight after cold ones still took 243 ms — and how reliably it is used depends on
  the caching headers: serving `max-age` instead of `no-cache` once gave 91 ms and a
  median of 225 ms. How the page is hosted is part of startup; Milestone 11 should
  measure it rather than assume it.
- **The ORT WASM engine is 14.5 MiB, 3.8 MiB gzipped.** Excluded from the asset budget
  by definition, but it is the largest download at startup and most of its time.
- **`npm audit` reports two high-severity advisories**, in Vite 8.2.2 and
  `source-map-js`. Both are development dependencies that predate this milestone and
  ship nothing to the page; `npm audit fix` is a separate change.
- **The privacy check: answered at Milestone 8.** No request after startup, and
  classification works with the server stopped. Recorded under Milestone 8's
  acceptance checks, with the DevTools steps to repeat it.
- **Case conversion, token classes and placeholder regexes: answered at Milestone 7.**
  Lowercasing and `\w` agree with JavaScript on every code point both versions assign,
  and the regexes are transliterated with fixtures proving them. The four
  differences found are fixed and recorded under Milestone 7's acceptance checks.

## Metrics

Quality, a size estimate, and browser latency and startup measured by `npm run bench`.
The model carried forward is **pruned**, 20,000
text keys; it ties the tuned word model on quality at a fraction of the vocabulary. It
ships as **INT8**, which ties FP32 on validation and test.

| Target | Goal | Best today | Status |
|---|---|---|---|
| Hard-negative FPR | < 3% | 59.04% (50k); 60.64% for pruned FP32; 61.45% deployed INT8 | misses; Milestone 12 |
| Calibration ECE | < 0.05 | 0.0096 test, 0.0069 validation, deployed INT8 at T = 1.3254 | **meets** |
| Classifier asset size | < 500 KiB | `model.onnx` (INT8) 19.9 KiB + `manifest.json` 0.3 KiB measured; ~251 KiB estimated for `vocab.bin` + `idf.f32`; 624.4 KiB staged as JSON today | Milestone 11 |
| Warm P90 latency | < 15 ms | 6.0–7.1 ms total, P99 9.1–11.2 ms; Milestone 10 baseline | **meets**, and the ~10 ms stretch |
| Startup to READY | < 200 ms | P50 304–310 ms cold cache, 89–111 ms warm; session creation is 281–285 ms of cold | misses cold; Milestone 11 |

Test, threshold 0.500:

| Model | Features | PR-AUC | Recall | FPR |
|---|---|---|---|---|
| baseline, Milestone 3 | 265,801 | 0.9788 | 0.8706 | 0.14% |
| word-tuned, `C = 32` | 265,801 | **0.9881** | 0.9502 | 0.43% |
| full, scale 0.1, `C = 64` | 793,305 | 0.9853 | 0.9403 | 0.14% |
| pruned, 20k keys, `C = 512` | 20,016 | **0.9892** | 0.9453 | 0.72% |
| pruned, INT8 `model.onnx` (deployed) | 20,016 | **0.9892** | 0.9453 | 0.72% |

The length-only control reaches 0.4392 PR-AUC, so every model above is measuring
something other than length. None of them catches three of four hand-written modern
phishing messages; see Known issues.

Targets are recorded in `docs/metrics.md` §1 and roadmap §6. The joblib artifacts are
training files and deliberately not comparable to the asset-size target, which counts
`model.onnx + vocab.bin + idf.f32 + manifest.json`. The graph and manifest are
measured; the ~251 KiB for vocabulary and IDF is Milestone 5's estimate less the
weights, before Milestone 11 fixes those formats. FP32 total is about 330 KiB; INT8
total is about 271 KiB.

### Browser baseline, Milestone 10, before any optimization

`npm run bench`, run twice back to back, 2026-12-09. Each range below is the two
runs. Environment: Intel i7-11370H, 8 logical cores, 32 GiB, Windows 11 (10.0.26300),
headless Chrome 158.0.8127.108, cross-origin isolated, timer step 5 µs. Not idle: CPU
load read 51% just after. Corpus: the 899 test and 249 hard-negative texts, median 293
code points, max 4,000; 200 warm-up classifications discarded, then three passes, 3,444
samples per run.

Warm latency, ms:

| Stage | P50 | P90 | P95 | P99 | Mean |
|---|---|---|---|---|---|
| normalization | 0.03 | 0.21–0.23 | 0.26–0.34 | 0.62–0.64 | 0.08–0.09 |
| word features | 0.01 | 0.08–0.09 | 0.11–0.12 | 0.24–0.25 | 0.03 |
| char features | 0.11–0.13 | 1.34–1.68 | 1.71–1.86 | 2.18–2.92 | 0.41–0.49 |
| vocabulary lookup | 0.30–0.34 | 2.83–3.24 | 3.52–3.77 | 4.47–5.10 | 0.92–1.04 |
| TF-IDF | 0.09–0.11 | 0.62–0.74 | 0.75–0.87 | 0.93–1.32 | 0.22–0.26 |
| structural features | 0.06–0.07 | 0.60–0.75 | 0.76–0.83 | 0.90–1.36 | 0.20–0.24 |
| vector preparation | 0.04–0.05 | 0.07–0.09 | 0.10–0.11 | 0.17–0.20 | 0.04–0.05 |
| ONNX | 0.18–0.21 | 0.31–0.32 | 0.34–0.38 | 0.54–0.57 | 0.21–0.23 |
| calibration | 0.00 | 0.01 | 0.01 | 0.01 | 0.00 |
| **total** | 0.84–0.99 | **6.04–7.13** | 7.42–8.15 | 9.13–11.20 | 2.12–2.44 |
| round trip (page) | 1.01–1.13 | 6.30–7.37 | 7.72–8.40 | 10.03–11.77 | 2.29–2.71 |

Startup to READY, ms, P50 over ten loads each:

| Phase | Cold cache | Warm cache |
|---|---|---|
| manifest | 4.8–4.9 | 3.3–3.6 |
| fetch | 9.0–9.7 | 5.2–6.5 |
| parse | 1.9–2.0 | 1.9–2.0 |
| vocabulary | 5.4–5.9 | 6.1–6.5 |
| idf | 0.5 | 0.6 |
| session | 280.9–284.7 | 69.2–90.1 |
| **total** | **304.2–309.7** | **88.5–110.7** |

Feature extraction is about 90% of the mean total and ONNX about 10%; vocabulary
lookup and character n-grams alone are about 63%. The distribution is long-tailed, P50
under 1 ms against P90 6–7 ms. The worst single samples, 17–36 ms, are rare (P99 is
9–11 ms); whether they are garbage collection or the machine's load was not determined.

### Character n-gram optimization, Milestone 10

2026-12-31, three versions built separately and run alternately, three runs each, 3,444
samples per run, headless Chrome on the baseline's machine. Ranges are the three runs,
ms. **Compare the rows with each other only**: the machine was about three times slower
than when the baseline was recorded (CPU load 68% just after; cause not found), so these
are not figures for the latency target.

| Version | Total mean | Total P90 | N-grams and lookup, mean |
|---|---|---|---|
| baseline, `73d67ac` | 6.77–7.03 | 19.70–20.52 | 4.40–4.56 |
| sliced n-grams, `034724c` (kept) | 5.75–6.04 | 15.77–16.70 | 3.29–3.40 |
| visitor, no arrays (dropped) | 5.88–6.53 | 16.45–17.29 | 3.40–3.82 |

Character n-grams alone went from a mean of 1.46–1.54 to 0.28–0.29. Vocabulary lookup,
about 2.9–3.0, is now the largest stage. On `034724c`, `feature_parity` passes on all
9,259 inputs and `browser_parity` passes with max |Δp| 8.16e-07 and 0 flips.

## Next milestone

**Milestone 11 — Binary runtime assets.**

`model.onnx`, `vocab.bin`, `idf.f32`, `manifest.json`, with startup measured per phase.
Not started; Milestone 10 is in progress. Milestone 10's breakdown bounds what the
formats can save: about 22 ms of a 305 ms cold start is the classifier's own assets.

## Session log (newest first)

**2026-12-31 — Milestone 10, n-gram optimization.** Compared the committed slicing and an
uncommitted visitor version against the baseline; kept the first, discarded the second.
Left for the milestone: rerun `npm run bench` on an idle machine to record the latency
after the optimization, then present it for approval.

**2026-11-23 — Milestone 9.** Four commits. The plan was `DequantizeLinear`; it was
dropped after measuring ORT's fusion into `MatMulNBits`. Recorded on 2026-12-09, after
re-running both parity checks, a mutation of each, and the page in headless Chrome.

To reproduce from the Milestone 8 artifacts, a few minutes:

```bash
uv run python -m training.scripts.export           # model.onnx = model.int8.onnx, 19.9 KiB
uv run python -m training.scripts.calibrate        # T = 1.325384, test ECE 0.0134 -> 0.0096
uv run python -m training.scripts.parity           # PASS, fp32 1.95e-06, int8 2.57e-06
uv run python -m training.scripts.browser_parity   # PASS, max |dp| 8.16e-07
npm run assets && npm run build && npm run preview # then the DevTools steps under Milestone 8
```

**2026-11-22 — Milestone 8.** Milestone 7 approved. Six commits, each pushed as it
landed. onnxruntime-web ran under Node 22 unchanged, so the end-to-end check needed no
second runtime. Parity held at the first run. The trim bug was found by comparing the
page against `predict` on a padded string.

To reproduce from the Milestone 7 artifacts, under a minute plus the browser check:

```bash
uv run python -m training.scripts.browser_parity   # PASS, max |dp| 2.70e-06
npm run assets && npm run build && npm run preview # then the DevTools steps above
```

**2026-11-15 — Milestone 7.** Milestone 6 approved. Five commits, each pushed as it
landed. A code-point sweep of both languages found the whitespace, digit, ignore-case
and word-boundary differences before any fixture was written. The corpus then caught
a wrong first fix for the word boundary that every fixture had passed. A first
mutation run over the full corpus was stopped by the host for low memory; the
fixtures-only rerun recorded above replaced it.

To reproduce from the Milestone 6 artifacts, about a minute:

```bash
uv run python -m training.scripts.export           # now also vocab.json, idf.json
uv run python -m training.scripts.feature_parity   # PASS, 9,259 inputs
```

**2026-11-15 — Milestone 6.** Milestone 5 approved. Built the hand-made two-node
export, the manifest and the parity check. Three commits, each pushed as it landed.
Parity held at the first run; nothing was tuned to make it pass.

To reproduce from the Milestone 5 artifacts, under a minute:

```bash
uv run python -m training.scripts.export   # model.fp32.onnx sha256 a750f6f3…def1a81
uv run python -m training.scripts.parity   # PASS, max |dp| 2.38e-06
```

**2026-10-18 — Milestone 5.** Milestones 3 and 4 were approved on 2026-10-17. Built a
fixed-vocabulary fit, the |coefficient| ranking and the pruning sweep. Four commits.

The first sweep, over `C` 8–128, put five of seven counts on the grid's top edge, so it
was rerun at 16–512 and the two counts that landed on 512 were probed at 1024 and 2048.
Those numbers are the ones recorded. Pruning helps at every count, which answers the
Milestone 4 question: the full system was overfitting, not carrying useless features.
At 20,000 keys it ties the word model rather than beating it.

To reproduce from the Milestone 4 artifacts, about five minutes for the sweep and as
long again for the refit:

```bash
uv run python -m training.scripts.prune
uv run python -m training.scripts.train \
    --vocabulary training/artifacts/pruning/vocab-20000.json --c-value 512 \
    --out training/artifacts/pruned
```

The ranking depends on `training/artifacts/full` exactly, so a fresh clone rebuilds
`full` first and checks it against sha256 `07ccd006…4a63f3`.

**2026-09-24 — Paused.** Milestones 2, 3 and 4 are all on
`feat/risk-scoring/scam-classifier-dataset`, pushed through `0ee41ae`, with no pull
request opened. Working tree clean, nothing uncommitted. Both Milestone 3 and
Milestone 4 are awaiting approval, and Milestone 5 does not begin until Milestone 4
has it.

To resume from a fresh clone: `npm install`, `uv sync`, then `download_sources` and
`build_dataset` — the raw archives, the corpus and `training/artifacts/` are all
gitignored. A correct corpus rebuild gives sha256 `ab747a09…b090d1`.

Then rebuild the three artifacts, none of which are in the repository:

```bash
uv run python -m training.scripts.train --features word     # ~15s, sha256 5c19c4d0…18d4cc
uv run python -m training.scripts.train --features full     # a few minutes
uv run python -m training.scripts.train --features word --c-value 32 \
    --out training/artifacts/word-tuned
```

`word` must come out byte-identical or something has changed that should not have.
The full fit was 2m23s at `C = 1.0`; the tuned `C = 64` default is slower. The
`word-tuned` artifact is not produced by any default and is the model the Milestone 4
comparison is read against, so rebuild it before quoting a number.

Milestone 5 is planned but unstarted. Its sweep is the long pole: seven candidate
feature counts plus the unpruned reference, each needing a genuine rebuild and
retrain, because truncating the final matrix does not count as pruning. Budget around
half an hour of fitting and run it in the background.

**2026-09-24 — Character n-grams kept.** The project owner confirmed the feature space
stays as contract section 4 defines it, rather than dropping character n-grams over
their cost on this corpus. Milestone 5 is unblocked on that question and still waiting
on approval of Milestone 4.

**2026-09-24 — Milestone 4.** Built character n-grams, the sixteen structural
features, the assembled vector, a tuning command, `evaluate --against`, and the
inspection command. Seven commits.

Two corrections happened along the way and both are recorded above rather than tidied
away. `metaFeatureScale = 1.0` was assumed neutral and is not — the structural block
carried 6.8x the norm of the text block, and the first full model was a sixteen-feature
length detector. Then the tuned comparison showed that most of the apparent damage was
regularization: `C = 1.0` under-fits a 793,289-feature space, and both feature sets
improve substantially at higher `C`.

The milestone's premise did not survive the measurement. At each feature set's own best
setting the full system is behind the word baseline, 0.9853 test PR-AUC against 0.9881.
Character n-grams do not pay for themselves on this corpus. Nothing was removed —
they are contract section 4 — and the decision is the project owner's.

**2026-09-23 — Milestone 3 recorded.** Re-ran every acceptance check against the built
corpus before writing them down: train, a byte-identical retrain, evaluate, predict in
all three input modes, the stale-corpus and missing-file exits, `dataset_report` and
`npm run check`. All pass. Documented the three new commands in `CLAUDE.md` and wrote
up the milestone here. Two documentation commits; no code changed. Presented for
review.

**2026-09-10 — Milestone 3.** Built the baseline: contract normalization and word
n-grams, the TF-IDF and Logistic Regression pipeline, train, evaluate with a
length-only control, and CLI predict. Four commits. Test PR-AUC 0.9788 against the
control's 0.4392, so the baseline is not reading length. Hard-negative FPR 54.62%
misses its target and is left for Milestones 4 and 12.

**2026-09-03 — Paused.** Milestone 2 is pushed to
`feat/risk-scoring/scam-classifier-dataset` and awaiting review; no pull request
opened yet. Working tree clean, nothing uncommitted. To resume: `npm install`,
`uv sync`, then `download_sources` and `build_dataset` — the raw archives and the
corpus are gitignored, so a fresh clone has to rebuild them. A correct rebuild gives
sha256 `ab747a09…b090d1`.

**2026-09-02 — Milestone 2.** Built the dataset pipeline: schema and JSONL I/O,
content-hash splits, ingestion of four public corpora, and the report command. The
corpus is 9,203 rows with a 249-row hard-negative set from SpamAssassin `hard_ham`.
Rebuild verified byte-identical. Five commits, presented for review.

**2026-09-02 — Milestone 1 approved.** Re-ran the acceptance checks from a clean
`main` before approval: `uv sync` 18 packages, imports clean, `npm run typecheck`
clean, `npm run build` 374 ms, `npm audit` 0 vulnerabilities, and the Chrome
round-trip against the dev server returning the placeholder
`legitimate` / `0.500` / `0.00 ms`.

**2026-09-01 — Milestone 1.** Built the training and web workspaces, the minimal page,
and the placeholder Worker round-trip. Verified in Chrome against the dev server.
Five commits, presented for review.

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
