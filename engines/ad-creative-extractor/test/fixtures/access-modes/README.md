# Access-mode & frame-handling fixtures

14 single-construct pages (groups **D** and **E** of the extractor coverage plan)
that pin down *which code path* each DOM construct takes.

These are not the golden fixture. `../news-page.html` asks "does a realistic page
produce sensible output?" — one page, four surfaces, holistic. These ask "does a
`<canvas>` ad route to the canvas extractor?" — one construct per page, so a
routing regression names its own culprit instead of shifting an aggregate count.

They are also not the promotion corpus. `promotion-test-corpus/` is keyed on
`data-promo-type` and answers *did we render promo type X*. These are keyed on
access mode + snapshot type + extraction notes and answer *did we extract it*.

> Note: this directory must not be named `coverage/` — the repo root
> `.gitignore` ignores that name for istanbul output, which would silently
> exclude every file here from version control.

## Layout

| file | contents |
|---|---|
| `expected.json` | one record per case: measured `expected` behaviour, plus a `target` where that behaviour is known-wrong |
| `access-modes.test.ts` | drives the real pipeline (`extractFeatures` → `scoreWithBreakdown` → `extract`) over each fixture |
| `*.html` | one fixture page per case |
| `assets/creative-frame.html` | same-origin frame document for `E36` |

## The `expected` / `target` split

Every `expected` block is **measured from the current implementation, not
predicted**. The suite is green on `main`.

Where a case also carries a `target`, the measured behaviour is known-wrong, and
an extra `documents gap:` test asserts the divergence *still exists*. Those tests
are the regression gate, inverted: fixing the underlying defect makes them fail,
which forces the expectation to be updated in the same commit as the fix. Nothing
silently starts passing.

9 of the 14 cases carry a `target`.

## What the D group establishes

`CandidateDetector` hardcodes two branches — iframe+cross-origin, else
`dom_subtree_accessible`. `resolveAccessMode()` implements the full seven-branch
routing but is imported only by its own unit test. The consequence, measured:

| construct | live path | resolver would say |
|---|---|---|
| `<canvas>` | `dom_subtree_accessible` | `canvas_region_only` |
| `<video>` | `dom_subtree_accessible` | `video_container_only` |
| shadow host | `dom_subtree_accessible` | `shadow_host_only` (unreachable — `nodeRole` is never populated) |
| `<img>` | `dom_text_and_image` | `image_only` is never emitted by any extractor |

`D32` is the parity gate: it asserts exactly `["parity-canvas", "parity-video"]`
diverge today. Wiring the resolver into the detector closes D27–D30 together, and
D32 fails until its expectation is updated to an empty list.

`metadata_and_bounds_only` (D30) is reachable only when `source.tagName` is
empty, which no real element satisfies — a defensive branch for synthetic
candidates, not a page state.

## What the E group establishes

The extractor performs **no frame descent of any kind**. A repo-wide search for
`contentDocument` / `contentWindow` / `srcdoc` returns nothing.

A `srcdoc` frame has no `src`, so `isCrossOriginSrc(null)` is false and it is
classified `dom_subtree_accessible`. `DomSubtreeExtractor` then reads the *host*
subtree of an element whose children live in the frame document — yielding empty
`domText`, zero links, zero images, and **no extraction note recording the loss**.

`E39` is the sharpest form: a host-level disclosure label pushes the frame to
**0.73**, past the 0.70 high-precision threshold, so a consumer receives a
confidently-flagged ad whose snapshot is entirely empty with nothing marking the
content as unreachable. Detection and extraction disagree, silently.

`E38` (`about:blank`) confirms the one frame case that is handled correctly: it
scores 0.28 and is ignored, and `cross_origin_iframe` rightly does not fire.

## Adding a case

1. Add the fixture HTML — one construct, an `id` on the surface under test.
2. Run the pipeline against it and **measure**; do not hand-write the expectation.
3. Add the record to `expected.json`. If current behaviour is wrong, put the
   measured value in `expected` and the intended value in `target` with a `gap`
   explaining why it is wrong.
4. Bump the case count in `access-modes.test.ts`'s manifest-integrity test.
