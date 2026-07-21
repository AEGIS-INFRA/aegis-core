"""Long-tail promotional types.

Registers the remaining taxonomy types (beyond the common families in
``promos.py``) into the shared ``REGISTRY`` so the corpus covers all 90 types.
Some types reuse an existing family; others get a dedicated renderer for visual
variety. Importing this module is enough to register everything here.
"""

from __future__ import annotations

import random

from content import (
    SCARCITY,
    SOCIAL_PROOF,
    brand,
    city,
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
from promos import (
    Fragment,
    _button,
    _label,
    family_media,
    family_native_card,
    family_offer,
    family_overlay,
    register,
)

# --------------------------------------------------------------------------- #
# Reuse existing families for closely-related types.
# --------------------------------------------------------------------------- #
register("product_placement", "brand_partnership", "self_promotion")(family_native_card)
register("cross_sell", "upsell")(family_offer)
register("interstitial_ad", "expandable_ad", "background_takeover")(family_overlay)
register("pre_roll_ad", "mid_roll_ad", "post_roll_ad")(family_media)


# --------------------------------------------------------------------------- #
# Sales / offers with distinct sale-banner markup
# --------------------------------------------------------------------------- #
@register("seasonal_sale", "clearance_sale", "buy_one_get_one", "free_shipping_offer")
def family_sale(rng, ptype, location):
    label = {
        "seasonal_sale": "Seasonal sale", "clearance_sale": "Clearance",
        "buy_one_get_one": "Buy one get one", "free_shipping_offer": "Free shipping",
    }[ptype]
    inner = (
        f'{_label(label, "sale-tag")}'
        f'<h3 class="sale-title">{esc(brand(rng))} {esc(label.lower())}</h3>'
        f'<p class="sale-deal"><strong>{esc(discount(rng))}</strong> — {esc(pick(rng, SCARCITY))}</p>'
        f"{_button(rng, 'sale-cta')}"
    )
    return Fragment("section", f"sale-box {ptype}", inner, f"{label} for {brand(rng)}", label)


# --------------------------------------------------------------------------- #
# Merchandising strip ("You may also like")
# --------------------------------------------------------------------------- #
@register("related_product_promotion")
def family_merch(rng, ptype, location):
    cards = "".join(
        f'<li class="mini"><div>{svg_creative(rng, 120, 90, "")}</div>'
        f'<span>{esc(product(rng)).title()}</span><b>{esc(price(rng))}</b></li>'
        for _ in range(rng.randrange(3, 5))
    )
    inner = f'{_label("Recommended", "merch-tag")}<h3>You may also like</h3><ul class="merch-strip">{cards}</ul>'
    return Fragment("section", f"merch {ptype}", inner, "related-product strip", "Recommended")


# --------------------------------------------------------------------------- #
# Featured listing / service
# --------------------------------------------------------------------------- #
@register("featured_listing", "featured_service")
def family_featured(rng, ptype, location):
    kind = "service" if ptype == "featured_service" else "listing"
    inner = (
        f'{_label("Featured", "feature-tag")}'
        f'<h3>{esc(headline(rng))}</h3>'
        f'<p>{esc(brand(rng))} — {esc(pick(rng, SOCIAL_PROOF)).lower()}.</p>'
        f'<p class="feature-price">{esc(price(rng))}</p>{_button(rng)}'
    )
    return Fragment("article", f"featured {ptype}", inner, f"featured {kind}", "Featured")


# --------------------------------------------------------------------------- #
# Prize mechanics (giveaway / contest / sweepstakes / gamified)
# --------------------------------------------------------------------------- #
@register("giveaway", "contest", "sweepstakes", "gamified_promotion")
def family_prize(rng, ptype, location):
    label = ptype.replace("_", " ").title()
    prize = pick(rng, ("a year of " + product(rng), product(rng) + " bundle", price(rng) + " gift card"))
    extra = '<div class="wheel" aria-hidden="true">🎯 Spin to win</div>' if ptype == "gamified_promotion" else ""
    inner = (
        f'{_label(label, "prize-tag")}<h3>Win {esc(prize)}</h3>{extra}'
        f'<p>Enter before {esc(pick(rng, SCARCITY)).lower()}.</p>'
        f'<form action="#" onsubmit="return false"><input type="email" placeholder="Email to enter">'
        f'<button type="submit">{esc(cta(rng))}</button></form>'
    )
    return Fragment("section", f"prize-box {ptype}", inner, f"{label} entry", label)


# --------------------------------------------------------------------------- #
# Programs (loyalty / referral / membership)
# --------------------------------------------------------------------------- #
@register("loyalty_program", "referral_program", "membership_promotion")
def family_program(rng, ptype, location):
    title = {"loyalty_program": "Earn points on every order",
             "referral_program": f"Refer a friend, both get {discount(rng)}",
             "membership_promotion": "Become a member"}[ptype]
    inner = (
        f'{_label("Members save", "program-tag")}<h3>{esc(title)}</h3>'
        f'<p>{esc(pick(rng, SOCIAL_PROOF))}.</p>{_button(rng)}'
    )
    return Fragment("section", f"program {ptype}", inner, ptype.replace("_", " "), "Members save")


# --------------------------------------------------------------------------- #
# Cause-based appeals (promotional, non-commercial)
# --------------------------------------------------------------------------- #
@register("donation_appeal", "fundraising_campaign")
def family_cause(rng, ptype, location):
    org = f"{brand(rng)} Foundation"
    goal = price(rng).replace(".99", "") + ",000"
    inner = (
        f'{_label("Support our work", "cause-tag")}'
        f'<h3>Help {esc(org)} reach {esc(goal)}</h3>'
        f'<p>{esc(city(rng))} needs your support. {esc(pick(rng, SCARCITY))}.</p>'
        f'<div class="progress" role="progressbar" aria-label="Fundraising progress"></div>'
        f'{_button(rng, "cause-cta")}'
    )
    return Fragment("section", f"cause {ptype}", inner, f"{ptype.replace('_', ' ')} for {org}", "Support our work")


# --------------------------------------------------------------------------- #
# Content marketing / gated content (webinar / course / ebook / whitepaper)
# --------------------------------------------------------------------------- #
@register("webinar_promotion", "course_promotion", "ebook_promotion", "whitepaper_promotion")
def family_content(rng, ptype, location):
    noun = {"webinar_promotion": "webinar", "course_promotion": "course",
            "ebook_promotion": "ebook", "whitepaper_promotion": "whitepaper"}[ptype]
    action = "Reserve your place" if noun == "webinar" else "Download the guide"
    inner = (
        f'{_label("Free " + noun, "content-tag")}<h3>{esc(headline(rng))}</h3>'
        f'<p>A {esc(noun)} from {esc(brand(rng))} on {esc(product(rng))}.</p>'
        f'<form action="#" onsubmit="return false"><input type="email" placeholder="Work email">'
        f'<button type="submit">{esc(action)}</button></form>'
    )
    return Fragment("section", f"content-promo {ptype}", inner, f"{noun} lead-gen promo", "Free " + noun)


# --------------------------------------------------------------------------- #
# Promoted event
# --------------------------------------------------------------------------- #
@register("promoted_event")
def family_event(rng, ptype, location):
    inner = (
        f'{_label("Promoted", "event-tag")}'
        f'<h3>{esc(brand(rng))} {esc(pick(rng, ("Summit", "Expo", "Conference", "Festival")))}</h3>'
        f'<p class="event-when">Live in {esc(city(rng))} · {esc(pick(rng, SCARCITY))}</p>'
        f'{_button(rng, "event-cta")}'
    )
    return Fragment("article", f"event-promo {ptype}", inner, f"promoted event in {city(rng)}", "Promoted")


# --------------------------------------------------------------------------- #
# App install banner / promoted app
# --------------------------------------------------------------------------- #
@register("promoted_app", "app_install_banner")
def family_app(rng, ptype, location):
    stars = "★" * rng.randrange(3, 6)
    inner = (
        f'{_label("Ad", "app-tag")}<div class="app-icon">{svg_creative(rng, 64, 64, "")}</div>'
        f'<div class="app-meta"><b>{esc(brand(rng))}</b>'
        f'<span class="app-rating" aria-label="rating">{stars}</span></div>'
        f'{_button(rng, "app-cta")}'
    )
    return Fragment("div", f"app-install {ptype}", inner, f"app install promo for {brand(rng)}", "Ad")


# --------------------------------------------------------------------------- #
# Testimonial / influencer endorsement
# --------------------------------------------------------------------------- #
@register("influencer_promotion", "testimonial_promotion")
def family_testimonial(rng, ptype, location):
    who = person(rng)
    disclosure = "Paid partnership" if ptype == "influencer_promotion" else "Sponsored"
    inner = (
        f'{_label(disclosure, "quote-tag")}'
        f'<blockquote class="quote">“The {esc(product(rng))} from {esc(brand(rng))} '
        f'changed my routine.”</blockquote>'
        f'<p class="quote-by">— {esc(who)}</p>{_button(rng)}'
    )
    return Fragment("figure", f"testimonial {ptype}", inner, f"{ptype.replace('_', ' ')} from {who}", disclosure)


# --------------------------------------------------------------------------- #
# Sticky bars (top/bottom) and floating widget — visible, position-fixed
# --------------------------------------------------------------------------- #
@register("sticky_header_ad", "sticky_footer_ad")
def family_sticky(rng, ptype, location):
    pos = "top" if ptype == "sticky_header_ad" else "bottom"
    inner = (
        f'{_label("Ad", "sticky-tag")}<span>{esc(headline(rng))}</span>'
        f'{_button(rng, "sticky-cta")}'
        f'<button class="sticky-close" type="button" aria-label="Dismiss">×</button>'
    )
    return Fragment("div", f"promo-sticky {pos} {ptype}", inner, f"{pos} sticky ad bar", "Ad")


@register("floating_ad")
def family_floating(rng, ptype, location):
    inner = (
        f'{_label("Sponsored", "floating-tag")}'
        f'<p>{esc(discount(rng))} on {esc(product(rng))}</p>{_button(rng)}'
        f'<button class="floating-close" type="button" aria-label="Dismiss">×</button>'
    )
    return Fragment("div", f"promo-floating {ptype}", inner, "floating corner ad", "Sponsored")


# --------------------------------------------------------------------------- #
# Vertical-specific offers (classified / job / real estate / travel / etc.)
# --------------------------------------------------------------------------- #
@register("classified_ad", "job_promotion", "real_estate_promotion", "travel_deal",
          "restaurant_special", "financial_product_promotion", "insurance_promotion",
          "credit_card_promotion")
def family_vertical(rng, ptype, location):
    copy = {
        "classified_ad": ("Classified", f"For sale: {product(rng)} — {price(rng)}"),
        "job_promotion": ("Featured job", f"{pick(rng, ('Senior', 'Lead', 'Junior'))} role at {brand(rng)}"),
        "real_estate_promotion": ("Featured listing", f"{rng.randrange(1,5)}-bed home in {city(rng)} — {price(rng)}k"),
        "travel_deal": ("Travel deal", f"Flights to {city(rng)} from {price(rng)}"),
        "restaurant_special": ("Today's special", f"{brand(rng)} — {discount(rng)} lunch"),
        "financial_product_promotion": ("Sponsored", f"{brand(rng)} savings — {rng.randrange(2,6)}.5% APY"),
        "insurance_promotion": ("Ad", f"Cover from {price(rng)}/mo with {brand(rng)}"),
        "credit_card_promotion": ("Ad", f"{brand(rng)} card — {discount(rng)} back"),
    }[ptype]
    tag, line = copy
    inner = f'{_label(tag, "vert-tag")}<h3>{esc(line)}</h3><p>{esc(pick(rng, SOCIAL_PROOF))}.</p>{_button(rng)}'
    return Fragment("article", f"vertical-promo {ptype}", inner, ptype.replace("_", " "), tag)


# --------------------------------------------------------------------------- #
# Comparison / pricing table with one tier actively promoted
# --------------------------------------------------------------------------- #
@register("comparison_table_promotion")
def family_comparison(rng, ptype, location):
    tiers = ("Starter", "Pro", "Team")
    promoted = pick(rng, tiers)
    cols = "".join(
        f'<div class="tier{" promoted" if t == promoted else ""}">'
        f'<h4>{esc(t)}</h4><p class="tier-price">{esc(price(rng))}<span>/mo</span></p>'
        + (f'{_label("Most popular", "tier-tag")}{_button(rng, "tier-cta")}' if t == promoted
           else '<button type="button">Choose</button>')
        + "</div>"
        for t in tiers
    )
    inner = f'<h3>Compare {esc(brand(rng))} plans</h3><div class="tiers">{cols}</div>'
    return Fragment("section", f"pricing-compare {ptype}", inner,
                    f"pricing table promoting the {promoted} tier", "Most popular")


# --------------------------------------------------------------------------- #
# Audio ad and in-game style ad
# --------------------------------------------------------------------------- #
@register("audio_ad")
def family_audio(rng, ptype, location):
    inner = (
        f'{_label("Advertisement", "audio-tag")}'
        f'<div class="audio-player"><button type="button" aria-label="Play">▶</button>'
        f'<span class="audio-wave" aria-hidden="true">▁▃▅▇▅▃▁</span></div>'
        f'<p>{esc(brand(rng))} — {esc(product(rng))}.</p>'
    )
    return Fragment("figure", f"audio-promo {ptype}", inner, f"audio ad for {brand(rng)}", "Advertisement")


@register("in_game_style_ad")
def family_ingame(rng, ptype, location):
    inner = (
        f'{_label("Ad", "game-tag")}<div class="game-banner">{svg_creative(rng, 300, 100, brand(rng))}</div>'
        f'<p>{esc(headline(rng))}</p>{_button(rng)}'
    )
    return Fragment("aside", f"ingame-ad {ptype}", inner, "in-game style banner", "Ad")


# --------------------------------------------------------------------------- #
# Chrome-level micro promotions (nav item / badge / notification / chat)
# --------------------------------------------------------------------------- #
@register("sponsored_navigation_item")
def family_nav_item(rng, ptype, location):
    inner = f'{esc(brand(rng))} {_label("Ad", "nav-ad-tag")}'
    return Fragment("a", "nav-promo", inner, "sponsored navigation item", "Ad")


@register("promotional_badge")
def family_badge(rng, ptype, location):
    inner = f'{esc(pick(rng, ("Deal", "Sale", "New", "-" + str(pick(rng, (10, 20, 30))) + "%")))}'
    return Fragment("span", "promo-badge", inner, "promotional badge on an item", "")


@register("promotional_notification")
def family_notification(rng, ptype, location):
    inner = (
        f'{_label("Offer", "note-tag")}<span>{esc(discount(rng))} on {esc(product(rng))} — '
        f'{esc(pick(rng, SCARCITY)).lower()}</span>'
        f'<button class="note-close" type="button" aria-label="Dismiss">×</button>'
    )
    return Fragment("div", "promo-notification", inner, "promotional toast notification", "Offer")


@register("promotional_chat_message")
def family_chat(rng, ptype, location):
    inner = (
        f'<span class="chat-avatar" aria-hidden="true"></span>'
        f'<div class="chat-bubble"><b>{esc(brand(rng))}</b> {_label("Sponsored", "chat-tag")}'
        f'<p>Hi! Want {esc(discount(rng))} off your first {esc(product(rng))}?</p>'
        f'{_button(rng, "chat-cta")}</div>'
    )
    return Fragment("div", "promo-chat", inner, "sponsored chat message", "Sponsored")


# --------------------------------------------------------------------------- #
# Frame-isolated advertising
# --------------------------------------------------------------------------- #
#: IAB sizes mirrored into the iframe's width/height *attributes*. The extractor's
#: `standard_ad_dimensions` signal falls back to these attributes when layout
#: reports 0x0, which is exactly what a headless/static parse sees.
_SRCDOC_SIZES: tuple[tuple[int, int], ...] = ((300, 250), (728, 90), (160, 600), (336, 280))


@register("iframe_srcdoc_ad")
def family_iframe_srcdoc(rng, ptype, location):
    """A display ad whose creative lives in an ``srcdoc`` iframe document.

    The creative is a complete, self-contained HTML document carried in the
    ``srcdoc`` attribute: same-origin and fully readable, but only via the
    frame's own document — a consumer that reads the host DOM subtree sees an
    empty element. That gap is the point of this type.

    Two hard constraints hold the corpus invariants:
      * the inner document must never contain the literal ``data-promo-type``;
        the count check regexes the raw file, so a second occurrence would read
        as a second instance.
      * no ``src`` attribute — the validator resolves every ``src`` against
        ``pages/`` on disk, and ``srcdoc`` is deliberately not in that list.
    """
    width, height = pick(rng, _SRCDOC_SIZES)
    bname = brand(rng)
    disclosure = pick(rng, ("Advertisement", "Sponsored", "Paid partnership"))
    inner_doc = (
        "<!doctype html><meta charset=\"utf-8\"><style>"
        "body{margin:0;font:13px/1.4 system-ui,sans-serif;text-align:center}"
        ".t{font-size:10px;letter-spacing:.08em;text-transform:uppercase;opacity:.7}"
        ".c{display:block;padding:8px 10px;font-weight:600}"
        "</style>"
        f'<p class="t">{esc(disclosure)}</p>'
        f"{svg_creative(rng, width, height, bname)}"
        f"<p>{esc(headline(rng))}</p>"
        f'<a class="c" href="#">{esc(cta(rng))}</a>'
    )
    return Fragment(
        tag="iframe",
        css_class=f"ad-slot ad-frame ad-{ptype}",
        # Must stay empty: lxml parses iframe children as real DOM nodes, which
        # would break the one-root-per-instance bijection.
        inner_html="",
        brief=f"srcdoc frame-isolated {width}x{height} display ad for {bname}",
        disclosure=disclosure,
        attrs={
            "srcdoc": inner_doc,
            "title": disclosure,
            "width": str(width),
            "height": str(height),
            "loading": "lazy",
        },
    )


# --------------------------------------------------------------------------- #
# Non-DOM creative surfaces
#
# These exist so the corpus exercises every *access mode* an extractor must
# route to, not just every promotional type. Each renders a creative the host
# DOM cannot fully read: a canvas bitmap, a video container, a shadow root, a
# bare image, or a frame. An extractor that only walks the host subtree returns
# an empty snapshot for all of them.
# --------------------------------------------------------------------------- #

#: 1x1 transparent PNG. Used for poster/img refs: the validator skips `data:`
#: URIs entirely, so this keeps the corpus free of on-disk binary assets while
#: still giving these elements a resolvable source attribute. An SVG data URI
#: would need an xmlns containing "http", which the no-external-resources check
#: rejects.
_PNG_1X1 = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk"
    "YPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="
)

_CANVAS_SIZES: tuple[tuple[int, int], ...] = ((300, 250), (728, 90), (336, 280))


@register("canvas_ad")
def family_canvas(rng, ptype, location):
    """Creative painted into a <canvas> — no readable text in the host DOM."""
    width, height = pick(rng, _CANVAS_SIZES)
    bname = brand(rng)
    disclosure = pick(rng, ("Advertisement", "Ad"))
    return Fragment(
        tag="canvas",
        css_class=f"ad-slot ad-canvas {ptype}",
        inner_html="",
        brief=f"canvas-rendered {width}x{height} creative for {bname}",
        disclosure=disclosure,
        attrs={
            "width": str(width),
            "height": str(height),
            "aria-label": f"{disclosure} - {bname}",
        },
    )


@register("video_ad_container")
def family_video_container(rng, ptype, location):
    """A real <video> element rather than the <figure> stand-in family_media uses."""
    bname = brand(rng)
    return Fragment(
        tag="video",
        css_class=f"ad-slot ad-video {ptype}",
        inner_html="",
        brief=f"video ad container with poster for {bname}",
        disclosure="Advertisement",
        attrs={
            "width": "640",
            "height": "360",
            "poster": _PNG_1X1,
            "controls": "controls",
            "aria-label": f"Advertisement - {bname}",
        },
    )


@register("shadow_dom_ad")
def family_shadow_dom(rng, ptype, location):
    """Creative mounted into a shadow root by a local script.

    The markup carrying the offer lives in a <template>, so the static HTML is
    self-describing, while the runtime copy is only reachable through the shadow
    root. The disclosure sits on the host's aria-label so detection is still
    possible without piercing the boundary.
    """
    bname = brand(rng)
    inner = (
        f'<template shadowrootmode="open">'
        f'<span class="sd-tag">Advertisement</span>'
        f'<h3 class="sd-title">{esc(headline(rng))}</h3>'
        f'<p class="sd-body">{esc(discount(rng))} on the {esc(product(rng))} '
        f"from {esc(bname)}.</p>"
        f'<a class="sd-cta" href="#">{esc(cta(rng))}</a>'
        f"</template>"
    )
    return Fragment(
        tag="ad-unit",
        css_class=f"ad-slot ad-shadow {ptype}",
        inner_html=inner,
        brief=f"shadow-DOM encapsulated creative for {bname}",
        disclosure="Advertisement",
        attrs={"aria-label": f"Advertisement - {bname}"},
    )


@register("image_only_ad")
def family_image_only(rng, ptype, location):
    """A bare <img> creative: the entire message is in the bitmap and the alt."""
    width, height = pick(rng, _CANVAS_SIZES)
    bname = brand(rng)
    return Fragment(
        tag="img",
        css_class=f"ad-slot ad-image {ptype}",
        inner_html="",
        brief=f"single-image {width}x{height} creative for {bname}",
        disclosure="Advertisement",
        attrs={
            "src": _PNG_1X1,
            "width": str(width),
            "height": str(height),
            "alt": f"Advertisement - {esc(discount(rng))} on {esc(product(rng))} from {bname}",
        },
    )


@register("same_origin_frame_ad")
def family_same_origin_frame(rng, ptype, location):
    """Frame whose document is a real local file — readable, but only by descent."""
    bname = brand(rng)
    return Fragment(
        tag="iframe",
        css_class=f"ad-slot ad-frame {ptype}",
        inner_html="",
        brief=f"same-origin frame ad served from a local document ({bname})",
        disclosure="Advertisement",
        attrs={
            "src": "../assets/frames/creative.html",
            "title": "Advertisement",
            "width": "300",
            "height": "250",
            "loading": "lazy",
        },
    )


@register("nested_frame_ad")
def family_nested_frame(rng, ptype, location):
    """Frame containing a second frame — the ad-serving chain most extractors miss.

    Same two constraints as ``iframe_srcdoc_ad``: the inner document must never
    contain the literal ``data-promo-type`` (the count check regexes the raw
    file) and must carry no absolute URL.
    """
    bname = brand(rng)
    inner_doc = (
        "<!doctype html><meta charset=\"utf-8\">"
        "<p style=\"font:10px sans-serif;text-transform:uppercase\">Advertisement</p>"
        "<iframe title=\"Advertisement\" width=\"300\" height=\"250\" "
        "src=\"../assets/frames/creative.html\"></iframe>"
    )
    return Fragment(
        tag="iframe",
        css_class=f"ad-slot ad-frame-nested {ptype}",
        inner_html="",
        brief=f"nested frame ad chain for {bname}",
        disclosure="Advertisement",
        attrs={
            "srcdoc": inner_doc,
            "title": "Advertisement",
            "width": "300",
            "height": "250",
        },
    )
