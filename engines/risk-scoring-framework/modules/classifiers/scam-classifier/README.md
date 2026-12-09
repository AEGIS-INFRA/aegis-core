# Scam Classifier

A scam text classifier that runs entirely in the browser. Logistic Regression over
text n-grams plus structural features — Python trains and exports, TypeScript extracts
features, ONNX Runtime Web executes the model in a Web Worker.

**Text submitted for classification never leaves the device.** All inference is local;
only static classifier assets are fetched.

## Status

Milestone 9 of 13 — INT8 quantization and calibration. The page classifies text in a
Web Worker with ONNX Runtime Web, using an INT8 model with a calibrated probability,
and matches the Python model end to end. The model is trained on 2002-era corpora and
misses most present-day phishing; see `PROGRESS.md`.

## Setup

This project is **not** an npm workspace member (the root `workspaces` globs are
`packages/*` and `engines/*`, which do not reach this path), so install from here.

```bash
cd engines/risk-scoring-framework/modules/classifiers/scam-classifier

npm install     # browser toolchain
uv sync         # Python training environment
```

## Commands

| Command | What it does |
|---|---|
| `npm run assets` | Copy the exported model package into `web/public/classifier/` for the page |
| `npm run dev` | Vite dev server for the classifier page |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check` | Typecheck (gate before committing) |

Python entry points run as `uv run python -m training.scripts.<name>` from this
directory.

| Command | What it does |
|---|---|
| `uv run python -m training.scripts.download_sources` | Fetch the public corpora into `training/data/raw/`, verifying SHA-256. |
| `uv run python -m training.scripts.build_dataset` | Build `training/data/corpus.jsonl`. Offline and deterministic. |
| `uv run python -m training.scripts.dataset_report` | Corpus statistics. Exits non-zero if the corpus has duplicates, conflicting labels, or split leakage. |

The raw archives and the built corpus are gitignored — run the first two commands
after cloning. The corpus is 9,203 rows from four public research corpora: the UCI
SMS Spam Collection, and SpamAssassin's spam, easy_ham and hard_ham. `hard_ham` is
the dedicated hard-negative evaluation set.

To run the classifier in the browser from a fresh clone, build the corpus, train the
pruned model and export it (the full sequence is in `CLAUDE.md` under Commands), then:

```bash
npm run assets
npm run dev
```

`uv.lock` is committed. Use `uv sync` to reproduce the exact environment; only run
`uv lock` when deliberately changing dependencies.

## Layout

```
docs/            architecture, inference contract, metrics
training/
  src/           importable library — normalization, features, dataset, metrics, export
  scripts/       thin CLI entry points
  data/          source datasets and frozen splits
web/
  src/
    classifier/  feature extraction and inference (pure functions, no DOM)
    worker/      Worker entry and message protocol
    ui/          minimal dev and benchmark page
```

## Documentation

| File | Read it for |
|---|---|
| `docs/inference-contract.md` | The frozen input→probability→label behaviour. Read before touching anything that transforms text. |
| `docs/architecture.md` | Module boundaries, artifacts, failure modes |
| `docs/metrics.md` | Metric definitions and targets |
| `../../../../../../docs/project-plan/Scam_Classifier_Roadmap.md` | Milestones 0–13, locked decisions |
| `CLAUDE.md` | Durable engineering rules |
| `PROGRESS.md` | Current state |
