# Metrics

What is measured, how it is defined, and what the targets are.

These are **engineering targets, not assumptions**. Measure and report honestly. A
clearly reported deviation is a valid milestone outcome; a number reverse-engineered to
match a target is not.

---

## 1. Targets

| Metric | Target | Stretch | Fixed by |
|---|---|---|---|
| Classifier asset size | < 500 KiB | ~280 KiB | M11, M13 |
| Warm inference P90 | < 15 ms | ~10 ms | M10 |
| Startup to READY | < 200 ms | — | M11 |
| Hard-negative FPR | < 3% | — | M12 |
| Calibration ECE | < 0.05 | — | M9 |

Quality metrics (PR-AUC, precision, recall) have no fixed target. The baseline in
Milestone 3 sets the reference, and every later change is judged against it — pruning,
quantization, and hard-negative work must not regress quality materially, and any
regression accepted in exchange for size or latency is recorded as a decision.

## 2. Classification quality

Reported on the test split unless stated otherwise. The positive class is `scam`.

| Metric | Definition |
|---|---|
| **PR-AUC** | area under the precision–recall curve. The headline quality number, because the corpus is imbalanced and PR-AUC does not flatter a classifier on abundant negatives |
| **ROC-AUC** | area under the ROC curve. Reported for comparability; PR-AUC leads |
| **Precision** | TP / (TP + FP) at the operating threshold |
| **Recall** | TP / (TP + FN) at the operating threshold |
| **F1** | harmonic mean of precision and recall |
| **FPR** | FP / (FP + TN) — legitimate messages flagged as scam |
| **FNR** | FN / (FN + TP) — scams missed |

Threshold-dependent metrics (precision, recall, F1, FPR, FNR) are meaningless without
the threshold. Always report the threshold alongside them.

## 3. Hard-negative false-positive rate

**Target: < 3%.**

FPR measured on the dedicated hard-negative evaluation set, kept separate from the
test split.

Hard negatives are legitimate messages that superficially resemble scams: retail
promotions, shipping and delivery updates, genuine account alerts, appointment
reminders, expiring verification codes, subscription notices, and other legitimately
urgent language.

This is tracked separately from general FPR because general FPR is dominated by easy
negatives and stays low even when the classifier is making exactly the mistake users
notice — flagging a real delivery notification. Hard-negative FPR is the number that
reflects the user-visible failure.

Per D7, a regression here is fixed with better data and retraining, not keyword
exceptions.

## 4. Calibration

**Target: ECE < 0.05.**

**ECE** — Expected Calibration Error. Predictions are partitioned into probability
bins; for each bin, the gap between mean predicted probability and observed positive
rate is measured; ECE is the sample-weighted mean of those gaps.

```
ECE = Σ_b (n_b / N) · | acc(b) − conf(b) |
```

Configuration: 15 equal-width bins over `[0, 1]`. The bin count is recorded with every
reported ECE, since the number is not comparable across different binnings.

Calibration is corrected by temperature scaling — dividing the logit by a fitted scalar
before the sigmoid — fitted on the validation split. Anything more elaborate requires
evidence that temperature scaling is insufficient.

**ECE is measured on the artifact that ships (D6).** If INT8 is deployed, ECE is
measured and temperature fitted against INT8 outputs. FP32 calibration numbers do not
transfer: quantization perturbs logits, and a temperature fitted on FP32 will be
subtly wrong for the model users actually run.

Milestone 9 reports four numbers together — FP32 ECE, INT8 ECE before calibration,
INT8 ECE after calibration, and the fitted temperature.

## 5. Model and asset size

**Target: < 500 KiB total. Stretch: ~280 KiB.**

**Classifier assets** means exactly these four files:

```
model.onnx        quantized linear model
vocab.bin         frozen ordered feature keys
idf.f32           Float32 IDF values
manifest.json     runtime constants
```

The budget applies to their **combined uncompressed size on disk**.

**Excluded:** the ONNX Runtime Web WASM engine. It is shared runtime infrastructure —
versioned, cached, and shipped independently of any one classifier — and is not an
artifact this project produces. Excluding it is a definitional choice, stated here so
that size reports are comparable across milestones.

Also excluded: application JavaScript, the Vite bundle, and anything under `web/`.

Every size report breaks the total down per file. A single aggregate number does not
tell you which artifact to attack, and the answer is usually the vocabulary.

Transfer size under gzip or brotli may be reported as additional context, but the
budget is measured uncompressed.

## 6. Latency

**Target: warm P90 < 15 ms. Stretch: ~10 ms.**

**Warm** means after assets are loaded and the runtime has been exercised by warm-up
iterations that are discarded. Cold-start numbers belong under startup (§7), not here.

Per-classification timings are instrumented separately (Milestone 10):

```
normalization
word feature generation
character feature generation
vocabulary lookup
vector preparation
TF-IDF
meta features
ONNX inference
calibration
total
```

Reported as P50, P90, P95, P99, and mean over a representative corpus — not a single
repeated string, whose cache behaviour flatters the result.

**Every latency number is reported with its environment:** CPU, OS, browser and
version, and whether the machine was otherwise idle. A P90 without hardware attached
is not a measurement.

## 7. Startup

**Target: < 200 ms to READY where practical.**

READY means the Worker can accept a classification request.

Measured as separate phases (Milestone 11), because one aggregate number does not
identify what to fix:

```
asset fetch / load
vocabulary decode
IDF load
ORT initialization
model initialization
total READY
```

Reported with the same environment details as §6, and noting cache state — a warm HTTP
cache and a cold one are different measurements.

## 8. Feature and model statistics

Reported with every trained model:

| Statistic | Note |
|---|---|
| Text feature count | vocabulary size after pruning |
| Structural feature count | 16 unless the contract changes |
| Total feature count | must equal `features.total` in the manifest |
| Training document count | the `n` in the IDF formula |
| Non-zero coefficient count | how much of the model does real work |
| Model file size | per artifact, FP32 and INT8 |

## 9. Reporting

Metrics are written machine-readable where useful — one JSON record per evaluation run
under `training/artifacts/` — so that runs are comparable without re-reading prose.

A run record carries at minimum: what was evaluated (model version, artifact path),
which split, the threshold, every §2 metric, and enough environment detail to
reproduce it.

Milestone summaries in `PROGRESS.md` quote the numbers that changed. The full records
stay in the artifacts directory.

## 10. Comparison discipline

- Compare against the Milestone 3 baseline, on the same split, at a stated threshold.
- Do not compare metrics computed at different thresholds without saying so.
- Do not compare an FP32 metric against an INT8 metric without labelling both.
- Report the split. Validation numbers are for choosing; test numbers are for reporting.
- When a change trades quality for size or latency, report both sides.
