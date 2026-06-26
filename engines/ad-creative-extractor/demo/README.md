# Ad Creative Extractor — browser demo

A local, visual smoke test of the detection + extraction pipeline running in a
real browser (where `getBoundingClientRect()` returns real geometry, unlike the
happy-dom test environment).

## Run

```bash
npm run demo
```

This starts Vite and opens the demo. It loads the golden sample page
(`test/fixtures/news-page.html`), runs `AegisDetectionOrchestrator` over it, and:

- draws a colored overlay over each **extracted** surface, labeled with its
  ad-likelihood and resulting `snapshotType`;
- lists every extracted surface in the side panel with its access mode and
  extraction notes;
- exposes an **`adLikelihoodThreshold`** slider — drag it to watch broad-recall
  (low threshold, more surfaces) vs high-precision (high threshold, only the
  high-confidence ad surfaces) detection in real time.

Overlay/border colors map to likelihood bands: green ≥0.90, teal ≥0.70,
orange ≥0.40, gray <0.40.

> The sidebar iframe points at a non-existent cross-origin URL, so the browser
> renders it as a broken frame — that is expected; detection only reads its
> `src` attribute to classify it as a cross-origin iframe.

## Build (optional)

```bash
npm run demo:build
```

Bundles the demo to `demo-dist/` (git-ignored). Used to verify the demo
compiles without launching a browser.
