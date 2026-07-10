# SFGATE homepage — detection results

Source: `demo/pages/SFGATE_ San Francisco_News_Page.mhtml` (saved snapshot of sfgate.com)
Engine: `AegisDetectionOrchestrator` · threshold **0.70** · 2381 DOM nodes scanned in 423ms

**2 creative(s) detected.** Counters — emitted: 2, below threshold: 0, extracted: 2.

| # | Score | Snapshot type | Access mode | Tag | Text / label |
|---|------:|---------------|-------------|-----|--------------|
| 0 | 0.78 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | FOOD2 Bay Area restaurants earn Michelin Guide's highest awa |
| 1 | 0.73 | `iframe_region` | `cross_origin_iframe_metadata_only` | `iframe` | Advertisement |

## Per-detection detail

### [0] score 0.78 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.18 recommendation_language, +0.15 cta_density
- **Text:** FOOD2 Bay Area restaurants earn Michelin Guide's highest award in stunnerHere's who won what, from where.Bay Area sandwich shop and bistro owner 'blacked out' after Michelin star win"I just screamed up there. I was just elated."Calif. sushi master credited with creating iconic dishes has died at 67A
- **Accessible text:** —
- **Link URLs:** `https://www.sfgate.com/food`, `https://www.sfgate.com/food/article/california-michelin-awards-2026-22319592.php`, `https://www.sfgate.com/food/article/healdsburg-restaurant-michelin-star-22321119.php`, `https://www.sfgate.com/food/article/katsuya-uechi-dies-22322367.php`, `https://www.sfgate.com/realestate/article/amys-kitchen-stinson-beach-home-22319059.php` _(+16 more)_
- **Image refs:** `https://s.hdnux.com/photos/01/55/61/65/28777816/3/rawImage.jpg`, `https://ntvcld-a.akamaihd.net/image/upload/w_840,h_560,c_fill,g_auto:text,f_auto/assets/F0A87790C262…`, `https://ntvcld-a.akamaihd.net/image/upload/w_200,h_60,c_fit,f_auto,fl_lossy,e_sharpen:70/assets/8099…`
- **Frame origin:** —
- **Extraction notes:** —

### [1] score 0.73 — `iframe_region`

- **Access mode:** `cross_origin_iframe_metadata_only`
- **Source tag:** `iframe`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.20 cross_origin_iframe, +0.08 standard_ad_dimensions
- **Text:** —
- **Accessible text:** Advertisement
- **Link URLs:** `cid:frame-499640FEFB9564A3748C1B9EEAC7B1F4@mhtml.blink`
- **Image refs:** —
- **Frame origin:** `cid:frame-499640FEFB9564A3748C1B9EEAC7B1F4@mhtml.blink`
- **Extraction notes:** `cross_origin_iframe`, `dom_not_accessible`, `capture_unavailable_cross_origin`
