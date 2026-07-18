# SFGATE_ San Francisco_News_Page — detection results

Source: `demo\pages\SFGATE_ San Francisco_News_Page.mhtml` (mhtml, origin `https://www.sfgate.com/`)
Engine: `AegisDetectionOrchestrator` · threshold **0.40** · 2381 DOM nodes scanned in 506ms

**5 creative(s) detected.** Counters — emitted: 9, below threshold: 0, extracted: 5.

| # | Score | Snapshot type | Access mode | Tag | Text / label |
|---|------:|---------------|-------------|-----|--------------|
| 0 | 0.73 | `iframe_region` | `cross_origin_iframe_metadata_only` | `iframe` | Advertisement |
| 1 | 0.65 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | — |
| 2 | 0.45 | `dom_text_and_image` | `dom_subtree_accessible` | `iframe` | — |
| 3 | 0.45 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | Advertisement |
| 4 | 0.45 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | Sponsor ContentThree Distinctive Hawaii Resorts - Which One  |

## Per-detection detail

### [0] score 0.73 — `iframe_region`

- **Access mode:** `cross_origin_iframe_metadata_only`
- **Source tag:** `iframe`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.20 cross_origin_iframe, +0.08 standard_ad_dimensions
- **Text:** —
- **Accessible text:** Advertisement
- **Link URLs:** `cid:frame-499640FEFB9564A3748C1B9EEAC7B1F4@mhtml.blink`
- **Image refs:** —
- **Frame origin:** `cid:frame-499640FEFB9564A3748C1B9EEAC7B1F4@mhtml.blink`
- **Extraction notes:** `cross_origin_iframe`, `dom_not_accessible`, `capture_unavailable_cross_origin`

### [1] score 0.65 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.20 ad_attr_tokens
- **Text:** —
- **Accessible text:** —
- **Link URLs:** —
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —

### [2] score 0.45 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `iframe`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label
- **Text:** —
- **Accessible text:** —
- **Link URLs:** —
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —

### [3] score 0.45 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label
- **Text:** Advertisement
- **Accessible text:** —
- **Link URLs:** —
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —

### [4] score 0.45 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label
- **Text:** Sponsor ContentThree Distinctive Hawaii Resorts - Which One Fits Your Trip?Adaptive reuse and the challenge of modern plumbing in existing buildingsInsurance Solutions Built for Multifamily Housing ProvidersGolden Hours and Warm Nights in Paso Robles: A Summer 2026 GuideA Personalized Online Learnin
- **Accessible text:** —
- **Link URLs:** `https://storystudio.sfgate.com/ritz-carlton-hawaii/?utm_source=hearst&utm_medium=native&utm_campaign…`, `https://storystudio.sfgate.com/2026/05/13/adaptive-reuse-and-the-challenge-of-modern-plumbing-in-exi…`, `https://storystudio.sfgate.com/insurance-solutions-built-for-multifamily-housing-providers/?utm_sour…`, `https://storystudio.sfgate.com/golden-hours-and-warm-nights-in-paso-robles-a-summer-2026-guide/?utm_…`, `https://storystudio.sfgate.com/2026/05/21/stellar-hollow-virtual-academy-a-personalized-online-learn…` _(+1 more)_
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —
