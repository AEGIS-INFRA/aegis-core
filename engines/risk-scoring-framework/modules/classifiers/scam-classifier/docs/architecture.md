# Architecture

How the scam classifier is put together, what runs where, and where the boundaries
are. The exact input→output behaviour lives in `inference-contract.md`; the targets
and their definitions live in `metrics.md`.

---

## 1. Shape of the system

Two halves that share one contract.

```
  OFFLINE (Python)                          ONLINE (browser)
  ───────────────────                       ────────────────────
  labelled corpus                           user text
        │                                        │
        ▼                                        ▼
  feature extraction ◄─── same contract ───► feature extraction
        │                  (inference-              │
        ▼                   contract.md)            ▼
  LogisticRegression                          Float32Array[1, N]
        │                                          │
        ▼                                          ▼
  prune → retrain                            ONNX Runtime Web (WASM)
        │                                          │
        ▼                                          ▼
  export + quantize + calibrate ──► artifacts ──► logit → probability → label
```

The offline half is a set of scripts. The online half is a Web Worker. The artifacts
are the only thing that crosses between them, and `manifest.json` is the only place
runtime constants live.

## 2. Runtime flow

```
main thread                          worker thread
───────────                          ─────────────
user types
   │
   ├── postMessage({ text }) ──────► normalize
   │                                 word n-grams ─┐
   │                                 char n-grams ─┼─► vocab lookup ─► TF-IDF ─► L2
   │                                 structural ───┘         │
   │                                                         ▼
   │                                              Float32Array[1, N]
   │                                                         │
   │                                                         ▼
   │                                               ONNX Runtime Web
   │                                                         │
   │                                                         ▼
   │                                            sigmoid(logit / temperature)
   │                                                         │
   │                                                         ▼
   ◄── postMessage({ label, probability, timings }) ──── threshold
   │
  render
```

The Worker exists for two reasons: it keeps feature extraction and WASM execution off
the main thread, and it gives the privacy boundary a clear shape — text enters the
Worker and results come back out, with nothing else crossing.

## 3. Where work is divided

| Concern | Lives in | Why |
|---|---|---|
| Normalization, tokenization, n-grams | Python **and** TypeScript | Must be identical; Python is canonical until parity is proven (D2) |
| Vocabulary and IDF construction | Python only | Computed once at training time, frozen into artifacts |
| Feature pruning and retraining | Python only | Requires the full corpus |
| Model arithmetic | ONNX graph | `MatMul → Add` and nothing else (D3); an INT8 model adds `Cast → Mul` on the stored weights only |
| Probability and thresholding | TypeScript | Trivial arithmetic; keeps the graph minimal |
| Runtime constants | `manifest.json` | Never literals in source (D4) |

Feature extraction is deliberately **not** compiled into the ONNX graph. Keeping it in
TypeScript makes the model small, keeps startup fast, and — most importantly — leaves
the feature pipeline inspectable in a debugger when a false positive needs
explaining.

## 4. Module boundaries

```
training/
  src/         importable library — normalization, features, dataset, metrics, export
  scripts/     thin CLI entry points; argument parsing and printing only
  data/        source datasets and frozen splits
  artifacts/   generated intermediate outputs, not committed

web/src/
  classifier/  normalize.ts, wordNgrams.ts, charNgrams.ts, metaFeatures.ts,
               featureVector.ts, model.ts — no DOM access
  worker/      Worker entry; message protocol; owns the ORT session
  ui/          minimal dev and benchmark page

shared/fixtures/   parity fixtures read by both Python and TypeScript
artifacts/classifier/   versioned production packages
```

Rules that keep this from rotting:

- `classifier/` modules are pure functions over strings and typed arrays. No DOM, no
  fetch, no globals. This is what makes them testable from Node and comparable against
  Python.
- `worker/` owns all I/O: asset loading, session lifecycle, and the message protocol.
- `scripts/` contains no logic worth testing. If a script grows an algorithm, that
  algorithm belongs in `src/`.
- The classifier imports nothing from AEGIS scoring, policy, or product packages. It
  produces a signal; it does not consume one.

## 5. Artifacts

### 5.1 The classifier package

```
artifacts/classifier/classifier-v1/
├── model.onnx        quantized linear model — int8 weights decoded, then MatMul → Add → logit
├── vocab.bin         frozen ordered feature keys; position = feature index
├── idf.f32           raw Float32 IDF values, parallel to the vocabulary
└── manifest.json     every runtime constant
```

These four files are **the classifier assets**, and the < 500 KiB budget applies to
their total. The ONNX Runtime Web WASM engine is excluded — it is shared runtime
infrastructure, versioned and cached independently, and not something this project
produces. `metrics.md` states this definition normatively.

### 5.2 Boundaries

| Category | Committed? | Notes |
|---|---|---|
| Source code | yes | |
| Source datasets | yes | under `training/data/` |
| Frozen splits | yes | reproducibility depends on them not moving |
| Generated intermediates | no | `training/artifacts/` |
| Benchmark results | selectively | when a milestone reports them |
| Production artifacts | yes | when intentionally part of a milestone or release |
| Caches, temporary outputs | no | |

Every committed artifact must have a documented command that regenerates it.

### 5.3 Versioning

`schemaVersion` describes the **contract** — feature ordering, structural feature set,
manifest shape, model I/O. The runtime rejects a `schemaVersion` it does not
implement rather than continuing with defaults.

`modelVersion` describes the **weights** at a fixed schema. A retrained model with an
unchanged contract bumps only `modelVersion`.

Reordering the vocabulary, adding a structural feature, or changing normalization is a
`schemaVersion` change (D5).

## 6. Privacy

The controlling requirement, restated where engineers will look for it. Full
statement in `inference-contract.md` §13.

**Text submitted for classification never leaves the device.** All inference is local.

Permitted network traffic: fetching the static classifier assets and the ORT WASM
engine at startup.

Forbidden: transmitting input text, extracted features, active feature indices,
n-grams, or any derivative of user input — in telemetry, analytics, remote logs, or
error reports.

This is verified as an acceptance check in Milestone 8: with the assets loaded,
classifying text must produce no network activity in DevTools, and the classifier must
keep working with the network disconnected.

## 7. Failure modes

Explicit, specific failures. No error framework, no generalized handler hierarchy.

| Failure | Behaviour |
|---|---|
| Missing or unreadable asset | fail with the asset name; do not fall back to a partial model |
| `schemaVersion` not implemented | reject with both versions named |
| Feature count ≠ `features.total` | fail; a length mismatch yields plausible wrong answers |
| ORT initialization failure | surface the underlying error; do not retry silently |
| Worker unavailable | report unavailable; do **not** fall back to main-thread inference without saying so |
| Invalid model output shape | fail rather than coercing |

Errors carry enough context to diagnose the problem and never embed the classified
text.

## 8. Performance shape

Where the time is expected to go, and therefore where optimization effort belongs.

For a short message against a ~20k feature vocabulary, feature extraction dominates:
character n-gram generation over the full string produces roughly `3 × length` lookups,
while the model itself is a single dense dot product over a mostly-zero vector. The
ONNX call is not the bottleneck, and Milestone 10 optimizes extraction first.

This is a hypothesis stated up front so that Milestone 10 can confirm or refute it
with measurements. It is **not** licence to optimize before profiling — the sequence
is instrument, measure, change one thing, measure again.

Startup cost is asset fetch, vocabulary decode, IDF load, and ORT initialization.
Milestone 11 measures these separately, because a single "startup" number does not
tell you which one to fix.

## 9. Technology

| Layer | Choice | Note |
|---|---|---|
| Training | Python 3.12+, NumPy, SciPy, pandas, scikit-learn | no PyTorch or TensorFlow without a demonstrated need |
| Export | ONNX, ONNX Runtime | parity checked against scikit-learn |
| Browser | TypeScript, Vite, ONNX Runtime Web | |
| Package manager | npm | matches the `aegis-core` monorepo (D8) |
| UI | plain TypeScript | no framework; a dev and benchmark page does not need one |

Python environment management uses `uv` where practical.
