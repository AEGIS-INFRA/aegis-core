# Ad Creative Extractor

In-page SDK that detects promotional surfaces on a web page and hands a consumer
a structured snapshot of each one. Detection is signal-scored and threshold-driven;
extraction is routed by *access mode*, so what can be read from a cross-origin
iframe differs from what can be read from an inline native card.

Spec lives in `docs/project-plan/Ad_Creative_Extractor_Roadmap.md`; current ticket
state in `PROGRESS.md`.

**Evaluating this engine?** Start with
[`test/corpus/EVALUATION_latest.txt`](test/corpus/EVALUATION_latest.txt) — a terminal-style dump of
a real evaluation run: every command, its output, and detection accuracy and
precision over 300 corpus pages. Regenerate it with:

```bash
python test/corpus/generate_evaluation.py   # ~80s: runs every stage, rewrites the dump
```

## Commands

```bash
npm run check        # typecheck + unit/integration tests — the commit gate
npm run test         # vitest only
npm run typecheck    # tsc --noEmit
npm run corpus:scan  # 300-page detection report (NOT part of the gate)

python test/corpus/generate_evaluation.py   # writes a new timestamped EVALUATION_*.txt dump
npm run build        # dist/ (ESM + CJS + d.ts)
```

`npm run check` must pass before every commit. `npm run corpus:scan` is a
reporting run and is deliberately excluded from it.

## Testing surfaces

Three different things are tested three different ways. They are not
interchangeable, and each answers a distinct question.

| surface | location | question | ground truth | run by |
|---|---|---|---|---|
| **Unit** | `src/**/*.test.ts` | does this function behave? | inline assertions | `npm run check` |
| **Golden fixture** | `test/fixtures/news-page.html` | does a realistic page produce sensible output end to end? | `test/fixtures/expected.json` (4 surfaces) | `npm run check` |
| **Access-mode fixtures** | `test/fixtures/access-modes/` | which *code path* does each DOM construct take? | `expected.json` (14 cases) | `npm run check` |
| **Corpus baseline** | `test/corpus/` | across 300 realistic pages, what fraction of real promotions do we detect? | `promotion-test-corpus/annotations/*.json` | `npm run corpus:scan` |

### Where results are written

Only the corpus scan produces a persisted artifact. Everything else asserts
in-process and reports pass/fail through vitest.

| file | contents |
|---|---|
| [`test/corpus/EVALUATION_latest.txt`](test/corpus/EVALUATION_latest.txt) | **shareable evaluation dump** — a terminal-style transcript with headline metrics, per-type and per-page breakdowns. Each run of `generate_evaluation.py` also writes a timestamped `EVALUATION_<timestamp>.txt` snapshot. |
| `test/corpus/results.md` | run summary, aggregate table, per-page table (300 rows), undetectable-type backlog, accuracy by type |
| `test/corpus/results.json` | the same data, machine-readable for diffing runs |

`EVALUATION_latest.txt` is the one to send someone assessing the extractor; `results.md`
is the raw report the scan writes.

### Regenerating the evaluation dump

```bash
python test/corpus/generate_evaluation.py
```

`generate_evaluation.py` runs the whole evaluation — the corpus validator, the
pytest suite, `npm run check`, and the 300-page `npm run corpus:scan` — captures
their real output, reads `results.json`, and writes a timestamped `EVALUATION_<timestamp>.txt` snapshot plus a stable `EVALUATION_latest.txt` mirror of the newest run. The section
structure is fixed in the script; only the numbers come from the run, so the dump
cannot silently drift from reality. Run it after any change that moves the metrics,
then commit the new `EVALUATION_*.txt` files. It takes ~80 seconds and needs the
full toolchain (Node/npm plus a Python venv with the corpus `requirements.txt`).

Both are committed. Re-run `npm run corpus:scan` and commit the updated
`results.md` whenever detection behaviour changes — the diff is the review
signal. They are **not** written to `promotion-test-corpus/reports/`, because
the generator's `clean_output()` wipes that directory on every regeneration.

### Access-mode fixtures: the `target` convention

`test/fixtures/access-modes/expected.json` records measured behaviour, not
intended behaviour, so the suite is green. Where current behaviour is known to be
wrong the record also carries a `target` block, and a `documents gap:` test
asserts the divergence *still exists*. That inverts the usual gate: fixing the
defect makes the test fail, which forces the expectation to be updated in the
same commit as the fix. Nothing starts passing silently.

Directory naming note: it is `access-modes/`, **not** `coverage/` — the repo root
`.gitignore` ignores `coverage/` for istanbul output and would silently exclude
every file in it from version control.

### Corpus baseline is a report, not a gate

The corpus carries 97 promotional types; the extractor has 10 signals. Whole
families (`countdown_promotion`, `scarcity_message`, `price_anchor_promotion`,
`advertorial`) have no corresponding signal and cannot be detected by
construction. A recall threshold here would be permanently red and quickly
ignored, so the run reports instead of asserting. The valuable output is the
ranked undetectable-types table — a signal-development backlog derived from data.

Read `test/corpus/README.md` before interpreting the numbers; there are two known
structural distortions (happy-dom has no layout engine, and several types exist
specifically to prove extraction gaps).

## The corpus

`promotion-test-corpus/` is a separately generated dataset — 300 self-contained
HTML pages with per-page JSON ground truth, 97 promotional types, no external
resources. It has its own README, generator, validator, and pytest suite:

```bash
cd promotion-test-corpus
python generator/generate.py --count 300 --seed 20260720 --validate
python -m pytest tests/
```

Note that the corpus pytest suite validates only that the *generator* is
self-consistent. Pointing the corpus at the extractor is what `npm run corpus:scan`
does.

## Key constraints (from the roadmap — do not relitigate)

- **D1** In-page SDK — cross-origin iframe pixels are inaccessible; record as
  unavailable, never fake.
- **D2** Consumer-agnostic — no imports from scoring/policy/AEGIS packages.
- **D4** Thresholds are config-driven (`detection.adLikelihoodThreshold`, default `0.40`).
- **D5** Exactly 6 `accessMode` and 6 `snapshotType` values — no aliases.
- **D6** No visual-capture library bundled; `captureScreenshot` defaults `false`.
