# Scam Classifier

A scam text classifier that runs entirely in the browser. Logistic Regression over
text n-grams plus structural features — Python trains and exports, TypeScript extracts
features, ONNX Runtime Web executes the model in a Web Worker.

**Text submitted for classification never leaves the device.** All inference is local;
only static classifier assets are fetched.

## Status

Milestone 1 of 13 — repository and browser skeleton. The Worker returns a placeholder
result; there is no model yet. See `PROGRESS.md`.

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
