"""Promotional component library.

Each promo *type* maps to a family renderer. A family produces a :class:`Fragment`
(root tag, classes, inner HTML, disclosure text, visibility). ``render_promo``
then wraps it in the single canonical root element carrying ``id="promo-NNN"`` and
``data-promo-type="<type>"`` — centralising that contract here means the corpus's
count invariant (one annotated instance ⇔ one ``[data-promo-type]`` element)
cannot drift.

This module covers the common families; the remaining long-tail types are
registered in ``promos_extra.py`` (added in a later commit) into the same
``REGISTRY``.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from typing import Callable

from content import (
    DISCLOSURES_AFFILIATE,
    DISCLOSURES_EXPLICIT,
    DISCLOSURES_SUBTLE,
    SCARCITY,
    SOCIAL_PROOF,
    brand,
    cta,
    discount,
    esc,
    headline,
    person,
    pick,
    price,
    product,
    svg_creative,
)
from models import PromoInstance, promo_id


@dataclass
class Fragment:
    """A rendered promo body, before the canonical root wrapper is applied."""

    tag: str
    css_class: str
    inner_html: str
    brief: str
    disclosure: str = ""
    visible: bool = True
    dynamic: bool = False
    #: Extra root-element attributes (e.g. an iframe's ``srcdoc``/``width``).
    #: Rendered in sorted order so output stays byte-deterministic.
    attrs: dict[str, str] = field(default_factory=dict)


#: HTML void elements — these take no closing tag. A family whose root is one of
#: these must leave ``inner_html`` empty; ``render_promo`` enforces that.
VOID_ELEMENTS: frozenset[str] = frozenset(
    {
        "area", "base", "br", "col", "embed", "hr", "img", "input",
        "link", "meta", "source", "track", "wbr",
    }
)

FamilyFn = Callable[[random.Random, str, str], Fragment]

#: type -> family renderer. Populated at import time by the @register decorator
#: and extended by promos_extra.py.
REGISTRY: dict[str, FamilyFn] = {}


def register(*types: str):
    """Decorator: bind one family renderer to one or more promo types."""

    def deco(fn: FamilyFn) -> FamilyFn:
        for t in types:
            REGISTRY[t] = fn
        return fn

    return deco


def _label(text: str, cls: str = "promo-label") -> str:
    return f'<span class="{cls}">{esc(text)}</span>' if text else ""


def _button(rng: random.Random, cls: str = "promo-cta") -> str:
    return f'<a class="{cls}" href="#" role="button">{esc(cta(rng))}</a>'


# --------------------------------------------------------------------------- #
# Family: display banner (rectangular ad units)
# --------------------------------------------------------------------------- #
_BANNER_SIZES = {
    "leaderboard_ad": (728, 90),
    "sidebar_ad": (300, 250),
    "inline_ad": (468, 60),
    "display_banner": (300, 250),
    "house_ad": (300, 250),
}


@register("display_banner", "leaderboard_ad", "sidebar_ad", "inline_ad", "house_ad")
def family_banner(rng: random.Random, ptype: str, location: str) -> Fragment:
    w, h = _BANNER_SIZES.get(ptype, (300, 250))
    if ptype == "sidebar_ad" and rng.random() < 0.4:
        w, h = 160, 600  # skyscraper variant
    is_house = ptype == "house_ad"
    disclosure = "From our newsroom" if is_house else pick(rng, DISCLOSURES_EXPLICIT)
    bname = brand(rng)
    inner = (
        f'{_label(disclosure, "ad-disclosure")}'
        f'<div class="ad-creative" style="max-width:{w}px">'
        f"{svg_creative(rng, w, h, bname)}</div>"
        f'<p class="ad-headline">{esc(headline(rng))}</p>'
        f"{_button(rng)}"
    )
    kind = "house ad for another section" if is_house else f"{w}x{h} display banner"
    return Fragment(
        tag="aside",
        css_class=f"ad-slot ad-{ptype}",
        inner_html=inner,
        brief=f"{kind} for fictional {bname}",
        disclosure=disclosure,
    )


# --------------------------------------------------------------------------- #
# Family: native card (looks like editorial / product content)
# --------------------------------------------------------------------------- #
@register(
    "native_ad", "sponsored_article", "sponsored_product", "sponsored_social_post",
    "advertorial", "recommended_product", "featured_product",
)
def family_native_card(rng: random.Random, ptype: str, location: str) -> Fragment:
    subtle = ptype in {"native_ad", "recommended_product", "featured_product"}
    disclosure = pick(rng, DISCLOSURES_SUBTLE if subtle else DISCLOSURES_EXPLICIT)
    bname = brand(rng)
    is_social = ptype == "sponsored_social_post"
    body = esc(headline(rng))
    if is_social:
        inner = (
            f'<header class="post-head"><span class="avatar" aria-hidden="true"></span>'
            f'<b>{esc(bname)}</b> {_label(disclosure, "post-tag")}</header>'
            f'<p class="post-body">{body} — {esc(product(rng))} that fits your routine.</p>'
            f'<div class="post-media">{svg_creative(rng, 500, 280, bname)}</div>'
            f'<footer class="post-actions">{_button(rng, "post-cta")}</footer>'
        )
        tag = "article"
    else:
        inner = (
            f'{_label(disclosure, "card-tag")}'
            f'<div class="card-media">{svg_creative(rng, 480, 260, bname)}</div>'
            f'<h3 class="card-title">{body}</h3>'
            f'<p class="card-dek">A closer look at the {esc(product(rng))} '
            f'from {esc(bname)}.</p>'
            f'<p class="card-byline">Paid for by {esc(bname)}</p>'
            f"{_button(rng)}"
        )
        tag = "article"
    return Fragment(
        tag=tag,
        css_class=f"content-card sponsored {ptype}",
        inner_html=inner,
        brief=f"native-styled {ptype.replace('_', ' ')} for {bname}",
        disclosure=disclosure,
    )


# --------------------------------------------------------------------------- #
# Family: offer / deal box
# --------------------------------------------------------------------------- #
@register(
    "limited_time_offer", "discount_offer", "coupon_offer", "flash_sale",
    "free_trial_offer", "subscription_upsell", "premium_upgrade", "bundle_offer",
)
def family_offer(rng: random.Random, ptype: str, location: str) -> Fragment:
    bname = brand(rng)
    has_code = ptype in {"coupon_offer", "discount_offer"}
    scar = pick(rng, SCARCITY)
    bits = [f'<h3 class="offer-title">{esc(headline(rng))}</h3>']
    if ptype in {"free_trial_offer", "subscription_upsell", "premium_upgrade"}:
        bits.append(f'<p class="offer-price">{esc(price(rng))}<span>/mo</span></p>')
        disclosure = pick(rng, ("Upgrade", "Members save", "Start free trial"))
    else:
        bits.append(
            f'<p class="offer-price"><del>{esc(price(rng))}</del> '
            f'<strong>{esc(price(rng))}</strong> '
            f'<span class="offer-save">{esc(discount(rng))}</span></p>'
        )
        disclosure = pick(rng, ("Special offer", "Limited-time offer", "Save today"))
    if has_code:
        bits.append(f'<p class="offer-code">Use code <b>{esc(bname.upper()[:6])}20</b></p>')
    bits.append(f'<p class="offer-scarcity">{esc(scar)}</p>')
    bits.append(_button(rng, "offer-cta"))
    return Fragment(
        tag="section",
        css_class=f"offer-box {ptype}",
        inner_html="".join(bits),
        brief=f"{ptype.replace('_', ' ')} for {bname}",
        disclosure=disclosure,
    )


# --------------------------------------------------------------------------- #
# Family: affiliate link / affiliate product card
# --------------------------------------------------------------------------- #
@register("affiliate_link")
def family_affiliate_link(rng: random.Random, ptype: str, location: str) -> Fragment:
    disclosure = pick(rng, DISCLOSURES_AFFILIATE)
    bname, prod = brand(rng), product(rng)
    inner = (
        f'the {esc(prod)} from {esc(bname)} '
        f'<sup class="aff-note" title="{esc(disclosure)}">[{esc(disclosure)}]</sup>'
    )
    return Fragment(
        tag="a",
        css_class="affiliate-link",
        inner_html=inner,
        brief=f"affiliate link to a {prod} inside body text",
        disclosure=disclosure,
    )


@register("affiliate_product_card")
def family_affiliate_card(rng: random.Random, ptype: str, location: str) -> Fragment:
    disclosure = pick(rng, DISCLOSURES_AFFILIATE)
    bname = brand(rng)
    inner = (
        f'<div class="aff-media">{svg_creative(rng, 320, 220, bname)}</div>'
        f'<h4 class="aff-title">{esc(headline(rng))}</h4>'
        f'<p class="aff-price">{esc(price(rng))}</p>'
        f'<p class="aff-disclosure">{esc(disclosure)}</p>'
        f'{_button(rng, "aff-cta")}'
    )
    return Fragment(
        tag="div",
        css_class="affiliate-card",
        inner_html=inner,
        brief=f"affiliate product card for {bname}",
        disclosure=disclosure,
    )


# --------------------------------------------------------------------------- #
# Family: overlay (modal/popup) — present but hidden until JS reveals it
# --------------------------------------------------------------------------- #
@register("promotional_popup", "modal_ad", "exit_intent_popup", "slide_in_ad")
def family_overlay(rng: random.Random, ptype: str, location: str) -> Fragment:
    disclosure = pick(rng, DISCLOSURES_EXPLICIT + ("Special offer", "Don't miss out"))
    bname = brand(rng)
    inner = (
        f'<div class="overlay-panel" role="dialog" aria-modal="true" '
        f'aria-label="Promotion">'
        f'{_label(disclosure, "overlay-tag")}'
        f'<h2 class="overlay-title">{esc(headline(rng))}</h2>'
        f'<p class="overlay-body">{esc(discount(rng))} on the {esc(product(rng))} '
        f'from {esc(bname)}.</p>'
        f'{_button(rng, "overlay-cta")}'
        f'<button class="overlay-close" type="button" aria-label="Dismiss">×</button>'
        f"</div>"
    )
    return Fragment(
        tag="div",
        css_class=f"promo-overlay {ptype}",
        inner_html=inner,
        brief=f"{ptype.replace('_', ' ')} revealed by local script",
        disclosure=disclosure,
        visible=False,
        dynamic=False,
    )


# --------------------------------------------------------------------------- #
# Family: promotional form (newsletter / lead gen) — no real endpoint
# --------------------------------------------------------------------------- #
@register("newsletter_promotion", "lead_generation_form")
def family_form(rng: random.Random, ptype: str, location: str) -> Fragment:
    is_news = ptype == "newsletter_promotion"
    disclosure = "Subscribe" if is_news else pick(rng, ("Download the guide", "Get the report"))
    title = "Join our newsletter" if is_news else f"Get the free {product(rng)} guide"
    inner = (
        f'<h3 class="promo-form-title">{esc(title)}</h3>'
        f'<p class="promo-form-copy">{esc(pick(rng, SOCIAL_PROOF))}. '
        f'{esc("No spam — unsubscribe any time." if is_news else "Instant download.")}</p>'
        f'<form class="promo-form-fields" action="#" onsubmit="return false">'
        f'<label>Email<input type="email" name="email" placeholder="you@example.com" required></label>'
        f'<button type="submit" class="promo-form-submit">{esc(disclosure)}</button>'
        f"</form>"
    )
    return Fragment(
        tag="section",
        css_class=f"promo-form {ptype}",
        inner_html=inner,
        brief=f"{'newsletter signup' if is_news else 'lead-gen form'} (promotional)",
        disclosure=disclosure,
    )


# --------------------------------------------------------------------------- #
# Family: sponsored listing / search result (looks organic)
# --------------------------------------------------------------------------- #
@register("sponsored_listing", "sponsored_search_result")
def family_listing(rng: random.Random, ptype: str, location: str) -> Fragment:
    disclosure = pick(rng, ("Ad", "Sponsored", "Promoted"))
    bname = brand(rng)
    inner = (
        f'<span class="result-tag">{esc(disclosure)}</span>'
        f'<a class="result-title" href="#">{esc(headline(rng))}</a>'
        f'<span class="result-url">{esc(bname.lower().replace(" ", ""))}.example</span>'
        f'<p class="result-snippet">Compare the {esc(product(rng))} range from '
        f'{esc(bname)} — {esc(pick(rng, SOCIAL_PROOF)).lower()}.</p>'
    )
    return Fragment(
        tag="div",
        css_class=f"search-result sponsored {ptype}",
        inner_html=inner,
        brief=f"{ptype.replace('_', ' ')} resembling an organic result",
        disclosure=disclosure,
    )


# --------------------------------------------------------------------------- #
# Family: simulated media player (video / podcast) — no real media, no network
# --------------------------------------------------------------------------- #
@register("video_ad", "podcast_sponsorship")
def family_media(rng: random.Random, ptype: str, location: str) -> Fragment:
    is_pod = ptype == "podcast_sponsorship"
    disclosure = "Sponsored" if is_pod else pick(rng, ("Advertisement", "Ad"))
    bname = brand(rng)
    inner = (
        f'{_label(disclosure, "media-tag")}'
        f'<div class="media-frame" role="img" aria-label="Sponsor spot">'
        f"{svg_creative(rng, 640, 360, bname)}"
        f'<button class="media-play" type="button" aria-label="Play">▶</button></div>'
        f'<p class="media-caption">{esc("This episode is brought to you by " if is_pod else "")}'
        f'{esc(bname)} — {esc(product(rng))}.</p>'
    )
    return Fragment(
        tag="figure",
        css_class=f"media-promo {ptype}",
        inner_html=inner,
        brief=f"{'podcast sponsor read' if is_pod else 'video ad spot'} for {bname}",
        disclosure=disclosure,
    )


# --------------------------------------------------------------------------- #
# Family: inline persuasion snippets (scarcity, social proof, countdown, anchor)
# --------------------------------------------------------------------------- #
@register("scarcity_message", "social_proof_promotion", "countdown_promotion",
          "price_anchor_promotion")
def family_inline(rng: random.Random, ptype: str, location: str) -> Fragment:
    if ptype == "scarcity_message":
        text, cls = pick(rng, SCARCITY), "scarcity"
        brief = "scarcity nudge on a product"
    elif ptype == "social_proof_promotion":
        text, cls = pick(rng, SOCIAL_PROOF), "social-proof"
        brief = "social-proof promotional line"
    elif ptype == "countdown_promotion":
        text = f"Offer ends in {rng.randrange(1, 23)}h {rng.randrange(10, 59)}m"
        cls, brief = "countdown", "countdown timer promotion"
    else:  # price_anchor_promotion
        text = f"Was {price(rng)} — now {price(rng)}"
        cls, brief = "price-anchor", "price-anchor discount framing"
    inner = f'<span class="{cls}-text">{esc(text)}</span> {_button(rng, "inline-cta")}'
    return Fragment(
        tag="div",
        css_class=f"inline-promo {ptype}",
        inner_html=inner,
        brief=brief,
        disclosure="",
    )


# --------------------------------------------------------------------------- #
# Public API
# --------------------------------------------------------------------------- #
def registered_types() -> tuple[str, ...]:
    """All promo types with a renderer, in taxonomy-stable sorted order."""
    return tuple(sorted(REGISTRY))


def render_promo(
    rng: random.Random, promo_type: str, n: int, location: str
) -> tuple[str, PromoInstance]:
    """Render one promo, returning (html, annotation) built from the same data."""
    family = REGISTRY[promo_type]
    frag = family(rng, promo_type, location)
    pid = promo_id(n)
    hidden_attr = "" if frag.visible else ' hidden style="display:none"'
    # Sorted for byte-determinism. Values are escaped with quote=True, so an
    # attribute may itself carry a whole HTML document (see ``srcdoc`` types).
    extra_attrs = "".join(f' {k}="{esc(v)}"' for k, v in sorted(frag.attrs.items()))
    open_tag = (
        f'<{frag.tag} id="{pid}" class="{esc(frag.css_class)}" '
        f'data-promo-type="{promo_type}"{extra_attrs}{hidden_attr}>'
    )
    if frag.tag in VOID_ELEMENTS:
        # Void elements take no closing tag; emitting one (`<img></img>`) is
        # invalid HTML and parsers discard it, so guard against a family
        # accidentally hanging content off one.
        if frag.inner_html:
            raise AssertionError(
                f"{promo_type}: <{frag.tag}> is a void element and cannot have inner HTML"
            )
        html = open_tag
    else:
        html = f"{open_tag}{frag.inner_html}</{frag.tag}>"
    inst = PromoInstance(
        id=pid,
        type=promo_type,
        css_selector=f"#{pid}",
        tag_name=frag.tag,
        visible_on_initial_load=frag.visible,
        inserted_dynamically=frag.dynamic,
        location=location,
        disclosure_text=frag.disclosure,
        brief_description=frag.brief,
    )
    return html, inst
