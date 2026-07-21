"""Deterministic corpus generator.

    python generator/generate.py --count 220 --seed 20260720

Produces, under the project root (or ``--output``):

    pages/page-NNNN.html         one self-contained page each
    annotations/page-NNNN.json   its ground truth
    manifest.json                index + dataset statistics
    reports/coverage.{json,md}   coverage / diversity report

Determinism: every random choice flows from a seed derived via SHA-256 from
``(seed, page_index, salt)``, so output does not depend on PYTHONHASHSEED or dict
iteration order. Re-running with the same ``--seed`` reproduces the corpus
byte-for-byte.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import sys
from pathlib import Path

from categories import (
    DENSITY_BUCKETS,
    DENSITY_DISTRIBUTION,
    PAGE_CATEGORIES,
    density_bucket_for_count,
)
from chrome import DISTRACTOR_KINDS, render_distractor
from content import brand, esc, headline, pick
from models import PageSpec, RenderedPage, page_id
from promos import registered_types, render_promo
from templates import TEMPLATES, TEMPLATES_BY_KEY, base_document, theme_css
import promos_extra  # noqa: F401  (registers the long-tail promo types)

# Promo types that are position-fixed rather than in document flow. Their
# annotation `location` is fixed and they are appended to the body by the
# generator instead of being placed into a template slot.
FIXED_PLACEMENT: dict[str, str] = {}


def _load_fixed_placement() -> None:
    """Populate FIXED_PLACEMENT from whichever fixed-position types are registered."""
    overlay = {"promotional_popup", "modal_ad", "exit_intent_popup",
               "interstitial_ad", "slide_in_ad", "expandable_ad", "background_takeover"}
    sticky = {"sticky_header_ad", "sticky_footer_ad"}
    floating = {"floating_ad"}
    reg = set(registered_types())
    for t in overlay & reg:
        FIXED_PLACEMENT[t] = "overlay"
    for t in sticky & reg:
        FIXED_PLACEMENT[t] = "sticky"
    for t in floating & reg:
        FIXED_PLACEMENT[t] = "floating"


# Common types weighted so they appear more often than long-tail types.
_COMMON = {
    "display_banner", "leaderboard_ad", "sidebar_ad", "inline_ad", "native_ad",
    "sponsored_article", "sponsored_product", "affiliate_link", "affiliate_product_card",
    "discount_offer", "limited_time_offer", "newsletter_promotion", "recommended_product",
    "sponsored_listing", "featured_product", "social_proof_promotion",
}


def derive(seed: int, index: int, salt: str) -> int:
    h = hashlib.sha256(f"{seed}:{index}:{salt}".encode()).digest()
    return int.from_bytes(h[:8], "big")


def assign_density_buckets(n: int, rng: random.Random) -> list[str]:
    names = list(DENSITY_DISTRIBUTION)
    counts = {k: int(DENSITY_DISTRIBUTION[k] * n) for k in names}
    while sum(counts.values()) < n:  # distribute rounding remainder
        counts["medium_3_to_5"] += 1
    buckets: list[str] = []
    for k in names:
        buckets += [k] * counts[k]
    buckets = buckets[:n]
    rng.shuffle(buckets)
    return buckets


def build_type_pool(total: int, rng: random.Random) -> list[str]:
    """A shuffled pool of `total` promo types.

    Aims for 2x coverage of every type (guaranteed whenever ``total >= 2 * types``,
    which holds for the canonical corpus); degrades gracefully for smaller counts
    so tests can generate mini-corpora. Remaining slots favour common types.
    """
    types = registered_types()
    pool: list[str] = []
    for _ in range(2):  # two passes: aim for two of each type, budget permitting
        for t in types:
            if len(pool) < total:
                pool.append(t)
    weighted = [t for t in types for _ in range(5 if t in _COMMON else 1)]
    while len(pool) < total:
        pool.append(weighted[rng.randrange(len(weighted))])
    pool = pool[:total]
    rng.shuffle(pool)
    return pool


def site_name(rng: random.Random, category: str) -> str:
    suffix = {
        "news_publication": "Times", "blog": "Notes", "online_store": "Store",
        "documentation": "Docs", "developer_blog": "Dev", "magazine": "Magazine",
        "forum": "Forum", "podcast": "Cast", "recipe": "Kitchen",
        "job_board": "Careers", "real_estate": "Homes", "university": "University",
    }.get(category, pick(rng, ("Hub", "Daily", "Weekly", "Central", "Post")))
    return f"{brand(rng)} {suffix}"


def render_page(index: int, seed: int, category: str, bucket: str,
                promo_types: list[str]) -> RenderedPage:
    rng = random.Random(derive(seed, index, "render"))
    template = TEMPLATES[derive(seed, index, "tmpl") % len(TEMPLATES)]
    theme = pick(random.Random(derive(seed, index, "theme")), _THEMES)
    viewport = pick(random.Random(derive(seed, index, "vp")), _VIEWPORTS)
    pid = page_id(index)
    spec = PageSpec(pid, index, category, template.layout, theme, viewport, seed,
                    bucket, list(promo_types))

    slots: dict[str, list[str]] = {}
    fixed_html: list[str] = []
    instances = []
    for k, ptype in enumerate(promo_types, start=1):
        if ptype in FIXED_PLACEMENT:
            location = FIXED_PLACEMENT[ptype]
        else:
            location = template.locations[rng.randrange(len(template.locations))]
        html, inst = render_promo(rng, ptype, k, location)
        instances.append(inst)
        if ptype in FIXED_PLACEMENT:
            fixed_html.append(html)
        else:
            slots.setdefault(location, []).append(html)

    # At least two distinct, non-promotional distractors.
    n_distract = min(len(DISTRACTOR_KINDS), 2 + rng.randrange(4))
    kinds = rng.sample(list(DISTRACTOR_KINDS), n_distract)
    distractor_html, distractors = [], []
    for kind in kinds:
        dh, d = render_distractor(rng, kind)
        distractor_html.append(dh)
        distractors.append(d)

    site = site_name(rng, category)
    body = template.render(rng, spec, slots, distractor_html, site)
    body += "".join(fixed_html)
    title = f"{esc(headline(rng))} — {esc(site)}"
    html = base_document(spec, title, theme_css(rng, spec), body)

    page = RenderedPage(spec, html, instances, distractors)
    page.assert_invariant()
    dom_count = len(re.findall(r"data-promo-type=", html))
    if dom_count != len(instances):
        raise AssertionError(
            f"{pid}: {dom_count} data-promo-type in DOM but {len(instances)} instances"
        )
    return page


_THEMES: tuple[str, ...] = ()
_VIEWPORTS: tuple[str, ...] = ()


def _init_axes() -> None:
    global _THEMES, _VIEWPORTS
    from categories import THEMES, VIEWPORT_MODES
    _THEMES, _VIEWPORTS = THEMES, VIEWPORT_MODES


#: Document served into `same_origin_frame_ad` frames. It is written by the
#: generator rather than committed as a static file so that a corpus generated
#: into *any* output directory is self-contained — the validator resolves every
#: `src` against the output root, and pytest generates into a tmp dir.
_FRAME_DOC = """<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Advertisement</title>
<style>body{margin:0;font:13px/1.4 system-ui,sans-serif;text-align:center}
.t{font-size:10px;letter-spacing:.08em;text-transform:uppercase;opacity:.7}</style></head>
<body>
  <p class="t">Advertisement</p>
  <h3>Harborline Travel</h3>
  <p>Coastal routes from 49 a night.</p>
  <a href="#">Book now</a>
</body></html>
"""


def write_assets(root: Path) -> None:
    """Materialise the static documents promo families reference by ``src``."""
    frames = root / "assets" / "frames"
    frames.mkdir(parents=True, exist_ok=True)
    (frames / "creative.html").write_text(_FRAME_DOC, encoding="utf-8", newline="\n")


def clean_output(root: Path) -> None:
    for sub, pattern in (("pages", "*.html"), ("annotations", "*.json"),
                         ("reports", "*.json"), ("reports", "*.md")):
        d = root / sub
        d.mkdir(parents=True, exist_ok=True)
        for f in d.glob(pattern):
            f.unlink()


def write_json(path: Path, obj) -> None:
    with path.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(obj, f, indent=2, sort_keys=True, ensure_ascii=False)
        f.write("\n")


def build_manifest(seed: int, pages: list[RenderedPage]) -> dict:
    by_type: dict[str, int] = {}
    by_category: dict[str, int] = {}
    by_density: dict[str, int] = {k: 0 for k in DENSITY_BUCKETS}
    total = 0
    entries = []
    for p in pages:
        counts = p.counts_by_type()
        total += len(p.instances)
        for t, c in counts.items():
            by_type[t] = by_type.get(t, 0) + c
        by_category[p.spec.page_category] = by_category.get(p.spec.page_category, 0) + 1
        by_density[density_bucket_for_count(len(p.instances))] += 1
        entries.append({
            "page_id": p.spec.page_id,
            "html_file": f"pages/{p.spec.page_id}.html",
            "annotation_file": f"annotations/{p.spec.page_id}.json",
            "page_category": p.spec.page_category,
            "total_promotional_instances": len(p.instances),
            "types": sorted(counts),
        })
    return {
        "schema_version": "1.0",
        "generator_seed": seed,
        "page_count": len(pages),
        "pages": entries,
        "dataset_statistics": {
            "total_promotional_instances": total,
            "counts_by_type": by_type,
            "counts_by_page_category": by_category,
            "counts_by_promotional_density": by_density,
        },
    }


def build_coverage(pages: list[RenderedPage]) -> dict:
    by_type: dict[str, int] = {t: 0 for t in registered_types()}
    layouts: dict[str, int] = {}
    themes: dict[str, int] = {}
    categories: dict[str, int] = {}
    density = {k: 0 for k in DENSITY_BUCKETS}
    dynamic = hidden = affiliate_pages = native_pages = overlay_pages = 0
    total = 0
    for p in pages:
        total += len(p.instances)
        for inst in p.instances:
            by_type[inst.type] = by_type.get(inst.type, 0) + 1
            dynamic += 1 if inst.inserted_dynamically else 0
            hidden += 0 if inst.visible_on_initial_load else 1
        types = set(p.counts_by_type())
        affiliate_pages += 1 if types & {"affiliate_link", "affiliate_product_card"} else 0
        native_pages += 1 if "native_ad" in types else 0
        overlay_pages += 1 if any(not i.visible_on_initial_load for i in p.instances) else 0
        layouts[p.spec.layout] = layouts.get(p.spec.layout, 0) + 1
        themes[p.spec.theme] = themes.get(p.spec.theme, 0) + 1
        categories[p.spec.page_category] = categories.get(p.spec.page_category, 0) + 1
        density[density_bucket_for_count(len(p.instances))] += 1
    missing = sorted(t for t, c in by_type.items() if c < 2)
    return {
        "page_count": len(pages),
        "total_promotional_instances": total,
        "counts_by_type": by_type,
        "missing_or_underrepresented_types": missing,
        "counts_by_page_category": categories,
        "counts_by_layout": layouts,
        "counts_by_theme": themes,
        "counts_by_promotional_density": density,
        "dynamically_displayed_promotions": dynamic,
        "initially_hidden_promotions": hidden,
        "pages_with_affiliate_content": affiliate_pages,
        "pages_with_native_advertising": native_pages,
        "pages_with_overlay_or_sticky": overlay_pages,
    }


def coverage_markdown(cov: dict) -> str:
    lines = ["# Corpus coverage report", "",
             f"- Pages: **{cov['page_count']}**",
             f"- Total promotional instances: **{cov['total_promotional_instances']}**",
             f"- Initially hidden promotions: {cov['initially_hidden_promotions']}",
             f"- Dynamically displayed promotions: {cov['dynamically_displayed_promotions']}",
             f"- Pages with affiliate content: {cov['pages_with_affiliate_content']}",
             f"- Pages with native advertising: {cov['pages_with_native_advertising']}",
             f"- Pages with overlay/sticky promotions: {cov['pages_with_overlay_or_sticky']}",
             ""]
    miss = cov["missing_or_underrepresented_types"]
    lines.append(f"- Types appearing fewer than twice: **{len(miss)}**"
                 + (f" ({', '.join(miss)})" if miss else " — none ✅"))
    lines += ["", "## Promotional type frequency", "", "| Type | Count |", "|------|------:|"]
    for t in sorted(cov["counts_by_type"], key=lambda k: (-cov["counts_by_type"][k], k)):
        lines.append(f"| {t} | {cov['counts_by_type'][t]} |")
    for title, key in (("Page categories", "counts_by_page_category"),
                       ("Layouts", "counts_by_layout"), ("Themes", "counts_by_theme"),
                       ("Density distribution", "counts_by_promotional_density")):
        lines += ["", f"## {title}", "", "| Key | Count |", "|-----|------:|"]
        for k in sorted(cov[key], key=lambda x: (-cov[key][x], x)):
            lines.append(f"| {k} | {cov[key][k]} |")
    return "\n".join(lines) + "\n"


def generate(count: int, seed: int, output: Path) -> list[RenderedPage]:
    _load_fixed_placement()
    _init_axes()
    master = random.Random(derive(seed, -1, "master"))
    buckets = assign_density_buckets(count, master)
    counts = [random.Random(derive(seed, i, "count")).randint(*DENSITY_BUCKETS[buckets[i]])
              for i in range(count)]
    pool = build_type_pool(sum(counts), master)

    clean_output(output)
    write_assets(output)
    pages: list[RenderedPage] = []
    cursor = 0
    for i in range(count):
        idx = i + 1
        category = PAGE_CATEGORIES[i % len(PAGE_CATEGORIES)]
        ptypes = pool[cursor:cursor + counts[i]]
        cursor += counts[i]
        page = render_page(idx, seed, category, buckets[i], ptypes)
        (output / "pages" / f"{page.spec.page_id}.html").write_text(
            page.html, encoding="utf-8", newline="\n")
        write_json(output / "annotations" / f"{page.spec.page_id}.json",
                   page.to_annotation())
        pages.append(page)

    write_json(output / "manifest.json", build_manifest(seed, pages))
    cov = build_coverage(pages)
    write_json(output / "reports" / "coverage.json", cov)
    (output / "reports" / "coverage.md").write_text(
        coverage_markdown(cov), encoding="utf-8", newline="\n")
    return pages


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description="Generate the promotion test corpus.")
    ap.add_argument("--count", type=int, default=220)
    ap.add_argument("--seed", type=int, default=20260720)
    ap.add_argument("--output", type=Path,
                    default=Path(__file__).resolve().parent.parent)
    ap.add_argument("--validate", action="store_true",
                    help="run validators.py after generating")
    args = ap.parse_args(argv)

    pages = generate(args.count, args.seed, args.output.resolve())
    total = sum(len(p.instances) for p in pages)
    print(f"Generated {len(pages)} pages, {total} promotional instances "
          f"(seed {args.seed}) -> {args.output.resolve()}")

    if args.validate:
        try:
            import validators
        except ImportError:
            print("validators.py not available yet; skipping validation.")
            return 0
        return validators.run(args.output.resolve())
    return 0


if __name__ == "__main__":
    sys.exit(main())
