# SFGATE homepage — detection results

Source: `demo/pages/SFGATE_ San Francisco_News_Page.mhtml` (saved snapshot of sfgate.com)
Engine: `AegisDetectionOrchestrator` · threshold **0.40** · 2381 DOM nodes scanned in 408ms

**9 creative(s) detected.** Counters — emitted: 13, below threshold: 0, extracted: 9.

| # | Score | Snapshot type | Access mode | Tag | Text / label |
|---|------:|---------------|-------------|-----|--------------|
| 0 | 0.78 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | FOOD2 Bay Area restaurants earn Michelin Guide's highest awa |
| 1 | 0.73 | `iframe_region` | `cross_origin_iframe_metadata_only` | `iframe` | Advertisement |
| 2 | 0.65 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | — |
| 3 | 0.60 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | FoodSprawling Bay Area food hall with Michelin cred is hidde |
| 4 | 0.60 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | CaliforniaNew fault capable of massive earthquakes discovere |
| 5 | 0.60 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | Best OfBest OfChosen by the Bay.The winners and finalists of |
| 6 | 0.45 | `dom_text_and_image` | `dom_subtree_accessible` | `iframe` | — |
| 7 | 0.45 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | Advertisement |
| 8 | 0.45 | `dom_text_and_image` | `dom_subtree_accessible` | `div` | Sponsor ContentThree Distinctive Hawaii Resorts - Which One  |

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

### [2] score 0.65 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.20 ad_attr_tokens
- **Text:** —
- **Accessible text:** —
- **Link URLs:** —
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —

### [3] score 0.60 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.15 cta_density
- **Text:** FoodSprawling Bay Area food hall with Michelin cred is hidden in an office buildingYou'll find everything from housemade pasta to fresh sashimi. By Madeline WellsAmy's Kitchen founder lists rare Bay Area beachfront retreatThe property feels like being teleported 8,000 miles away to a luxe tropical r
- **Accessible text:** —
- **Link URLs:** `https://www.sfgate.com/food/article/omakase-world-market-22310004.php`, `https://www.sfgate.com/author/madeline-wells/`, `https://www.sfgate.com/realestate/article/amys-kitchen-stinson-beach-home-22319059.php`, `https://www.sfgate.com/author/kasia-pawlowska/`, `https://www.sfgate.com/sports/` _(+25 more)_
- **Image refs:** `https://ntvassets-a.akamaihd.net/3EB00EAA897746F1A3417C9CEE8A95B6.png`, `https://cdn-channels-pixel.ex.co/events/0012000001fxZm9AAE?integrationType=DEFAULT&template=design%2…`, `https://ntvassets-a.akamaihd.net/8099EF0B171D404588706808CB0A30DE.png`
- **Frame origin:** —
- **Extraction notes:** —

### [4] score 0.60 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.15 cta_density
- **Text:** CaliforniaNew fault capable of massive earthquakes discovered in California"We needed to go explore by excavating it."California's coastal expansion has come at a tremendous costThe past 165 years have been devastating for the coast.Zizians member charged with murdering parentsMassive, mile-wide meg
- **Accessible text:** —
- **Link URLs:** `https://www.sfgate.com/bayarea`, `https://www.sfgate.com/bayarea/article/california-earthquake-activity-22319073.php`, `https://www.sfgate.com/california/article/dune-loss-study-22319407.php`, `https://www.sfgate.com/bayarea/article/zizians-cult-murder-charge-22319113.php`, `https://www.sfgate.com/centralcoast/article/massive-pod-dolphins-california-22317789.php` _(+17 more)_
- **Image refs:** `https://ntvcld-a.akamaihd.net/image/upload/w_840,h_560,c_fill,g_auto:text,f_auto/assets/F0A87790C262…`, `https://ntvcld-a.akamaihd.net/image/upload/w_200,h_60,c_fit,f_auto,fl_lossy,e_sharpen:70/assets/8099…`
- **Frame origin:** —
- **Extraction notes:** —

### [5] score 0.60 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label, +0.15 cta_density
- **Text:** Best OfBest OfChosen by the Bay.The winners and finalists of Best of Bay Area 2026 have been revealed. Meet the winners!Best OfThe best moving companies in the East BayBest OfThe best moving companies in San FranciscoBest OfThe best moving companies in San FranciscoBest OfWhy homeowners use USA Bath
- **Accessible text:** —
- **Link URLs:** `https://www.sfgate.com/best/`, `https://www.sfgate.com/bestofbayarea-winners/#//`, `https://www.sfgate.com/best/map/best-moving-companies-east-bay/`, `https://www.sfgate.com/best/map/best-moving-companies-san-francisco/`, `https://www.sfgate.com/best/map/best-bathroom-remodeling-companies-sacramento/#usabath` _(+4 more)_
- **Image refs:** `https://img.revcontent.com/?url=https://cdn.revcontent.com/assets/img/full_color_name.png&static=tru…`
- **Frame origin:** —
- **Extraction notes:** —

### [6] score 0.45 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `iframe`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label
- **Text:** —
- **Accessible text:** —
- **Link URLs:** —
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —

### [7] score 0.45 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label
- **Text:** Advertisement
- **Accessible text:** —
- **Link URLs:** —
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —

### [8] score 0.45 — `dom_text_and_image`

- **Access mode:** `dom_subtree_accessible`
- **Source tag:** `div`
- **Detection attributes (signals):** +0.45 explicit_disclosure_label
- **Text:** Sponsor ContentThree Distinctive Hawaii Resorts - Which One Fits Your Trip?Adaptive reuse and the challenge of modern plumbing in existing buildingsInsurance Solutions Built for Multifamily Housing ProvidersGolden Hours and Warm Nights in Paso Robles: A Summer 2026 GuideA Personalized Online Learnin
- **Accessible text:** —
- **Link URLs:** `https://storystudio.sfgate.com/ritz-carlton-hawaii/?utm_source=hearst&utm_medium=native&utm_campaign…`, `https://storystudio.sfgate.com/2026/05/13/adaptive-reuse-and-the-challenge-of-modern-plumbing-in-exi…`, `https://storystudio.sfgate.com/insurance-solutions-built-for-multifamily-housing-providers/?utm_sour…`, `https://storystudio.sfgate.com/golden-hours-and-warm-nights-in-paso-robles-a-summer-2026-guide/?utm_…`, `https://storystudio.sfgate.com/2026/05/21/stellar-hollow-virtual-academy-a-personalized-online-learn…` _(+1 more)_
- **Image refs:** —
- **Frame origin:** —
- **Extraction notes:** —
