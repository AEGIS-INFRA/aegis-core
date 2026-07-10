# Real-page detection checks

Saved real-world pages used to sanity-check the extractor against production
markup (not the curated golden fixture).

## SFGATE homepage

`SFGATE_ San Francisco_News_Page.mhtml` — a full saved snapshot of sfgate.com.

Run the extractor over it and log every detected creative:

```bash
npx vite-node "demo/pages/detect-sfgate.ts"
```

The harness extracts the HTML document out of the MHTML archive, loads it into a
happy-dom `Window`, wires the DOM globals the engine needs, and runs the real
`AegisDetectionOrchestrator` at `adLikelihoodThreshold: 0.40`. It prints a table
of detections (score, access mode, snapshot type, text/link) plus counters, and
writes a decoded `sfgate.html` (git-ignored) alongside the archive.

### Observed result (threshold 0.40)

- Finds the genuine ad surfaces: a cross-origin `iframe_region` labeled
  "Advertisement", ad-slot containers, and the "Sponsor Content" native ad.
- Also over-fires on a few dense editorial homepage cards — a real
  precision finding on production markup. Raising the threshold toward ~0.70
  trims most of that editorial noise (at the cost of the lower-confidence ad
  slots). Calibration is tracked under tickets 11.2 / 11.3.
