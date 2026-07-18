# Sample pages for the scanner

Saved real-world pages used to sanity-check the extractor against production
markup (not the curated golden fixture). These are just inputs — the generic
scanner at `demo/scan-page.ts` is what runs them.

## Scanning a page

Point the scanner at any saved page — an MHTML archive (`.mhtml`/`.mht`) or a
plain HTML file (`.html`/`.htm`):

```bash
# from engines/ad-creative-extractor
npm run scan -- "demo/pages/SFGATE_ San Francisco_News_Page.mhtml"
npm run scan -- test/fixtures/news-page.html --threshold 0.70

# or directly
npx vite-node demo/scan-page.ts <page-file> [--threshold 0.40] [--no-report]
```

The scanner loads the page into a happy-dom `Window` (recovering the original
origin URL from MHTML headers so cross-origin iframe detection behaves as it did
live), runs the real `AegisDetectionOrchestrator`, prints a table of detections
(score, snapshot type, access mode, tag, label) plus counters to the console,
and — unless `--no-report` — writes a Markdown + JSON report to
`demo/test_results/` named after the input file.

Flags:

- `--threshold <0..1>` — `adLikelihoodThreshold` (default `0.40`).
- `--no-report` — print to the console only, skip the report files.

## Included sample

`SFGATE_ San Francisco_News_Page.mhtml` — a full saved snapshot of sfgate.com.
Its homepage packs editorial cards next to bare "Advertisement" divider labels,
which makes it a good stress test for disclosure-signal precision (see the
`nearbyDisclosure` guard in `src/features/disclosure.ts`). At threshold `0.40`
the scanner finds the genuine ad surfaces — a cross-origin `iframe_region`, ad
slots, and the native "Sponsor Content" unit — without tagging the editorial
cards.
