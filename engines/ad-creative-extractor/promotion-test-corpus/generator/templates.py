"""Page templates (archetypes) and theming.

A template turns a :class:`PageSpec` plus already-rendered promo/distractor HTML
into a full, self-contained HTML document. Templates differ *structurally* (DOM
shape, number of columns, how content is grouped), not just cosmetically, so the
corpus does not look machine-cloned.

Contract with the generator:
* Each template declares the in-flow promo ``locations`` it can host.
* ``render`` receives ``slots`` — a ``{location: [html, ...]}`` map — and places
  each list into the region matching that location, so an instance's annotated
  ``location`` is always truthful.
* Fixed-position promos (overlay / sticky / floating) are appended to the body by
  the generator, independent of the template.
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Callable

from chrome import (
    article_body,
    editorial_recommendations,
    site_footer,
    site_header,
)
from content import brand, city, esc, headline, paragraph, person, pick, product
from models import PageSpec

Slots = dict[str, list[str]]

# --------------------------------------------------------------------------- #
# Theming — CSS custom properties per theme, plus layout scaffolding.
# --------------------------------------------------------------------------- #
_THEME_VARS: dict[str, dict[str, str]] = {
    "light": {"bg": "#ffffff", "fg": "#1f2933", "muted": "#6b7280", "accent": "#2563eb", "card": "#f8fafc", "line": "#e5e7eb"},
    "dark": {"bg": "#0f172a", "fg": "#e2e8f0", "muted": "#94a3b8", "accent": "#38bdf8", "card": "#1e293b", "line": "#334155"},
    "high_contrast": {"bg": "#000000", "fg": "#ffffff", "muted": "#dddddd", "accent": "#ffff00", "card": "#111111", "line": "#ffffff"},
    "muted": {"bg": "#f4f2ee", "fg": "#3a3a3a", "muted": "#8a8378", "accent": "#8c7b5a", "card": "#eceae4", "line": "#d8d3c8"},
    "colorful": {"bg": "#fff7ed", "fg": "#3b0764", "muted": "#9333ea", "accent": "#e11d48", "card": "#fce7f3", "line": "#fbcfe8"},
    "corporate": {"bg": "#ffffff", "fg": "#0b1f33", "muted": "#5a6b7b", "accent": "#0a558c", "card": "#eef3f8", "line": "#d5dde5"},
    "editorial": {"bg": "#fbfaf7", "fg": "#222020", "muted": "#77716a", "accent": "#9a2b2b", "card": "#f3f0ea", "line": "#e2ddd3"},
    "retro": {"bg": "#fdf6e3", "fg": "#3b2f2f", "muted": "#8a6d3b", "accent": "#cb4b16", "card": "#f7edd6", "line": "#e6d7ac"},
    "minimalist": {"bg": "#ffffff", "fg": "#111111", "muted": "#999999", "accent": "#111111", "card": "#fafafa", "line": "#ededed"},
    "luxury": {"bg": "#101014", "fg": "#f5f0e6", "muted": "#b7a98c", "accent": "#c8a34e", "card": "#1a1a20", "line": "#2c2a2f"},
}

_FONTS = (
    "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
    "Georgia, 'Times New Roman', serif",
    "'Courier New', ui-monospace, monospace",
    "Helvetica, Arial, sans-serif",
)


def theme_css(rng: random.Random, spec: PageSpec) -> str:
    v = _THEME_VARS[spec.theme]
    body_font = _FONTS[0] if spec.theme in {"corporate", "minimalist"} else pick(rng, _FONTS)
    radius = pick(rng, ("0", "4px", "8px", "14px"))
    maxw = pick(rng, ("960px", "1080px", "1200px", "1320px"))
    responsive = spec.viewport_mode != "desktop_first"
    media = (
        "@media (max-width:720px){.layout{grid-template-columns:1fr!important}"
        ".site-nav ul{flex-wrap:wrap}}" if responsive else ""
    )
    return (
        "<style>"
        f":root{{--bg:{v['bg']};--fg:{v['fg']};--muted:{v['muted']};"
        f"--accent:{v['accent']};--card:{v['card']};--line:{v['line']};--radius:{radius}}}"
        f"*{{box-sizing:border-box}}body{{margin:0;background:var(--bg);color:var(--fg);"
        f"font-family:{body_font};line-height:1.5}}"
        f".wrap{{max-width:{maxw};margin:0 auto;padding:16px}}"
        "a{color:var(--accent)}h1,h2,h3{line-height:1.2}"
        ".site-header{display:flex;justify-content:space-between;align-items:center;"
        "gap:16px;padding:12px 16px;border-bottom:1px solid var(--line)}"
        ".brand{font-weight:800;font-size:1.2rem}"
        ".site-nav ul{display:flex;gap:14px;list-style:none;margin:0;padding:0}"
        ".layout{display:grid;gap:24px;margin-top:20px}"
        ".two{grid-template-columns:2fr 1fr}.three{grid-template-columns:1fr 3fr 1fr}"
        ".grid{grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}"
        ".card,.content-card,.offer-box,.affiliate-card{background:var(--card);"
        "border:1px solid var(--line);border-radius:var(--radius);padding:14px;margin:12px 0}"
        ".ad-slot{background:var(--card);border:1px dashed var(--line);border-radius:var(--radius);"
        "padding:10px;margin:14px 0;text-align:center}"
        ".ad-disclosure,.card-tag,.post-tag,.result-tag,.media-tag,.overlay-tag,.promo-label{"
        "font-size:.7rem;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}"
        ".promo-cta,.offer-cta,.overlay-cta,.aff-cta,.post-cta,.inline-cta,.promo-form-submit{"
        "display:inline-block;margin-top:8px;padding:8px 14px;background:var(--accent);color:#fff;"
        "border:0;border-radius:var(--radius);text-decoration:none;cursor:pointer}"
        ".offer-save{color:#fff;background:#dc2626;padding:2px 6px;border-radius:4px;font-size:.8rem}"
        ".promo-overlay{position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;"
        "align-items:center;justify-content:center;z-index:50}"
        ".overlay-panel{background:var(--bg);max-width:420px;padding:24px;border-radius:var(--radius);position:relative}"
        ".overlay-close{position:absolute;top:8px;right:8px;background:none;border:0;font-size:1.4rem;cursor:pointer;color:var(--fg)}"
        ".promo-sticky{position:fixed;left:0;right:0;background:var(--card);border-top:1px solid var(--line);"
        "padding:10px;text-align:center;z-index:40}.promo-sticky.top{top:0}.promo-sticky.bottom{bottom:0}"
        ".promo-floating{position:fixed;right:16px;bottom:16px;max-width:280px;background:var(--card);"
        "border:1px solid var(--line);border-radius:var(--radius);padding:12px;z-index:40}"
        ".cookie-banner{background:var(--card);border:1px solid var(--line);padding:12px;border-radius:var(--radius);margin:12px 0}"
        ".site-footer{margin-top:32px;border-top:1px solid var(--line);padding:20px 16px;color:var(--muted);"
        "display:flex;gap:32px;flex-wrap:wrap}.footer-col ul{list-style:none;padding:0}"
        "svg{display:block;border-radius:var(--radius)}"
        f"{media}</style>"
    )


# Benign script: dismiss overlays / sticky bars and expose an opener. No network.
_SCRIPT = (
    "<script>document.addEventListener('click',function(e){"
    "var c=e.target.closest('.overlay-close,.sticky-close,.floating-close');"
    "if(c){var p=c.closest('.promo-overlay,.promo-sticky,.promo-floating');if(p)p.style.display='none';}"
    "var o=e.target.closest('[data-open-promo]');"
    "if(o){var t=document.getElementById(o.getAttribute('data-open-promo'));"
    "if(t){t.hidden=false;t.style.display='flex';}}"
    "});</script>"
)


def base_document(spec: PageSpec, title: str, style: str, body: str) -> str:
    return (
        "<!doctype html>\n"
        '<html lang="en" data-theme="' + spec.theme + '" data-layout="' + spec.layout + '">\n'
        "<head>\n<meta charset=\"utf-8\">\n"
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        f"<title>{esc(title)}</title>\n{style}\n</head>\n"
        f"<body>\n{body}\n{_SCRIPT}\n</body>\n</html>\n"
    )


def _slot(slots: Slots, loc: str) -> str:
    return "".join(slots.get(loc, []))


# --------------------------------------------------------------------------- #
# Templates
# --------------------------------------------------------------------------- #
@dataclass
class Template:
    key: str
    layout: str
    locations: tuple[str, ...]  # in-flow promo locations this template hosts
    render: Callable[[random.Random, PageSpec, Slots, list[str], str], str]


def _t_editorial(rng, spec, slots, distractors, site):
    paras = article_body(rng, rng.randrange(4, 7))
    # weave article_body promos in after paragraphs, spacing them out
    body_promos = list(slots.get("article_body", []))
    if body_promos:
        segments = paras.split("</p>")
        woven: list[str] = []
        for i, seg in enumerate(segments):
            woven.append(seg)
            if i < len(segments) - 1:
                woven.append("</p>")
                if body_promos and i % 2 == 1:
                    woven.append(body_promos.pop(0))
        woven.extend(body_promos)  # any remainder after the last paragraph
        paras = "".join(woven)
    main = (
        f'<article class="post"><h1>{esc(headline(rng))}</h1>'
        f'<p class="byline">By {esc(person(rng))} in {esc(city(rng))}</p>'
        f"{_slot(slots,'header')}{paras}{''.join(distractors[:1])}</article>"
        f"{editorial_recommendations(rng)}{''.join(distractors[1:])}"
    )
    aside = f'<aside class="rail">{_slot(slots,"sidebar")}</aside>'
    body = (
        f'<div class="wrap">{site_header(rng, site)}'
        f'<div class="layout two"><div>{main}</div>{aside}</div>'
        f"{site_footer(rng, site)}</div>"
    )
    return body


def _t_store(rng, spec, slots, distractors, site):
    normal_cards = "".join(
        f'<div class="card product"><div class="p-media">{_svg_card(rng)}</div>'
        f'<h3>{esc(product(rng)).title()}</h3><p class="p-price">{esc(_p(rng))}</p>'
        '<button type="button">Add to cart</button></div>'
        for _ in range(rng.randrange(4, 9))
    )
    grid_promos = "".join(slots.get("card_grid", []))
    body = (
        f'<div class="wrap">{site_header(rng, site)}'
        f'{_slot(slots,"header")}'
        f'<h1>{esc(brand(rng))} store</h1>'
        f'<div class="layout"><aside class="rail">{_slot(slots,"sidebar")}'
        f'<div class="card"><h4>Filters</h4><p>Price, brand, rating</p></div>'
        f"{''.join(distractors)}</aside>"
        f'<div class="grid">{normal_cards}{grid_promos}</div></div>'
        f"{site_footer(rng, site)}</div>"
    )
    return body


def _t_feed(rng, spec, slots, distractors, site):
    posts = []
    feed_promos = list(slots.get("main_feed", []))
    for i in range(rng.randrange(5, 9)):
        posts.append(
            f'<article class="card post"><header><b>{esc(person(rng))}</b> '
            f'<span class="muted">@{esc(person(rng).split(" ")[0].lower())}</span></header>'
            f"<p>{esc(paragraph(rng, rng.randrange(1,3)))}</p></article>"
        )
        if feed_promos and i % 2 == 1:
            posts.append(feed_promos.pop(0))
    posts.extend(feed_promos)  # any remainder
    body = (
        f'<div class="wrap">{site_header(rng, site)}{_slot(slots,"header")}'
        f'<h1>Your feed</h1><div class="feed">{"".join(posts)}</div>'
        f"{''.join(distractors)}{site_footer(rng, site)}</div>"
    )
    return body


def _t_dashboard(rng, spec, slots, distractors, site):
    panels = "".join(
        f'<div class="card"><h3>{esc(x)}</h3><p class="p-price">{esc(_p(rng))}</p>'
        f"<p class=\"muted\">{esc(paragraph(rng,1))}</p></div>"
        for x in pick(rng, ((("Revenue", "Active users", "Tickets", "Latency"),
                             ("Orders", "Signups", "Churn", "Uptime"))))
    )
    body = (
        f'<div class="wrap">{site_header(rng, site)}'
        f'<div class="layout three"><aside class="rail"><nav><b>Menu</b><ul>'
        f'<li><a href="#">Overview</a></li><li><a href="#">Reports</a></li></ul></nav>'
        f'{_slot(slots,"sidebar")}</aside>'
        f'<main>{_slot(slots,"header")}<div class="grid">{panels}{"".join(slots.get("main_feed",[]))}</div></main>'
        f'<aside class="rail">{"".join(distractors)}</aside></div>'
        f"{site_footer(rng, site)}</div>"
    )
    return body


def _t_magazine(rng, spec, slots, distractors, site):
    cards = "".join(
        f'<article class="card"><div class="p-media">{_svg_card(rng)}</div>'
        f"<h3>{esc(headline(rng))}</h3><p>{esc(paragraph(rng,1))}</p></article>"
        for _ in range(rng.randrange(4, 8))
    )
    body = (
        f'<div class="wrap">{site_header(rng, site)}'
        f'<section class="hero"><h1>{esc(brand(rng))} Magazine</h1>'
        f"<p>{esc(paragraph(rng,2))}</p>{_slot(slots,'header')}</section>"
        f'<div class="grid">{cards}{"".join(slots.get("card_grid",[]))}</div>'
        f"{''.join(distractors)}{site_footer(rng, site)}</div>"
    )
    return body


def _t_docs(rng, spec, slots, distractors, site):
    body_promos = "".join(slots.get("article_body", []))
    sections = "".join(
        f"<h2>{esc(x)}</h2><p>{esc(paragraph(rng, rng.randrange(2,4)))}</p>"
        + (body_promos if x == "Usage" else "")
        for x in ("Overview", "Install", "Usage", "API", "FAQ")
    )
    body = (
        f'<div class="wrap">{site_header(rng, site)}'
        f'<div class="layout two"><article>{_slot(slots,"header")}'
        f"<h1>{esc(product(rng)).title()} docs</h1>{sections}</article>"
        f'<aside class="rail">{"".join(distractors)}</aside></div>'
        f"{site_footer(rng, site)}</div>"
    )
    return body


def _svg_card(rng: random.Random) -> str:
    from content import svg_creative
    return svg_creative(rng, 320, 180, pick(rng, ("", brand(rng))))


def _p(rng: random.Random) -> str:
    from content import price
    return price(rng)


TEMPLATES: tuple[Template, ...] = (
    Template("editorial", "two_column", ("header", "sidebar", "article_body"), _t_editorial),
    Template("store", "grid", ("header", "sidebar", "card_grid"), _t_store),
    Template("feed", "feed", ("header", "main_feed"), _t_feed),
    Template("dashboard", "dashboard", ("header", "sidebar", "main_feed"), _t_dashboard),
    Template("magazine", "magazine", ("header", "card_grid"), _t_magazine),
    Template("docs", "single_column", ("header", "article_body"), _t_docs),
)

TEMPLATES_BY_KEY: dict[str, Template] = {t.key: t for t in TEMPLATES}
