# Test pages

Saved real-world pages the extractor is checked against (separate from the
curated unit-test fixture in `test/fixtures/`). These are just inputs — the
runners in `demo/` are generic and have nothing page-specific in them.

Add a test page by dropping an `.mhtml`/`.mht` or `.html`/`.htm` file into this
directory; the suite picks it up automatically.

## Run the whole suite

Scans every page here and writes one consolidated report to
`demo/test_results/results.md` (+ `results.json`):

```bash
# from engines/ad-creative-extractor
npm run scan:all                 # threshold 0.40
npm run scan:all -- --threshold 0.70
```

`results.md` lists every test page with a summary row (nodes, detections,
extracted) and a per-page detection table. Regenerate it any time — it is the
tracked, reviewable record of how the extractor behaves on these pages.

## Scan a single page

For a quick ad-hoc check, print one page's detections to the console (no report
file):

```bash
npm run scan -- demo/pages/sfgate.mhtml
npm run scan -- test/fixtures/news-page.html --threshold 0.70
```

## How it works

Both runners load the page into a happy-dom `Window` (recovering the origin URL
from MHTML headers so cross-origin iframe detection behaves as it did live), then
run the real `AegisDetectionOrchestrator`. Shared logic lives in `demo/lib/`
(`load-page.ts`, `scan.ts`, `format.ts`).

## Current samples

- `sfgate.mhtml` — a saved sfgate.com homepage. Its editorial cards sit next to
  bare "Advertisement" divider labels, making it a good stress test for
  disclosure-signal precision (see the `nearbyDisclosure` guard in
  `src/features/disclosure.ts`).
- `news-page.html` — a copy of the golden unit-test fixture, as a small
  self-contained sample.
