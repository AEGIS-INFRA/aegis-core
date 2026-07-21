"""Non-promotional page chrome and distractors.

Two kinds of thing live here:

* **Chrome** — headers, navigation, article bodies, footers. Ordinary content
  that frames a page and is never annotated.
* **Distractors** — realistic elements that a naive detector might mistake for
  promotions (cookie notices, login forms, share bars, comments…). These carry a
  stable id and are recorded in the annotation's ``negative_distractors`` with a
  reason they are *not* promotional, so false positives are measurable.

None of these emit a ``data-promo-type`` attribute — that attribute is reserved
exclusively for real promotional instances.
"""

from __future__ import annotations

import random
from typing import Callable

from content import brand, city, esc, paragraph, person, pick, product
from models import Distractor

# --------------------------------------------------------------------------- #
# Chrome (never annotated)
# --------------------------------------------------------------------------- #
_NAV_ITEMS = ("Home", "News", "Guides", "Reviews", "About", "Contact", "Help",
              "Topics", "Community", "Archive", "Careers", "Search")


def site_header(rng: random.Random, site_name: str) -> str:
    items = pick(rng, ((4, 5, 6)))
    links = "".join(
        f'<li><a href="#">{esc(x)}</a></li>' for x in _NAV_ITEMS[:items]
    )
    return (
        f'<header class="site-header"><div class="brand">{esc(site_name)}</div>'
        f'<nav class="site-nav" aria-label="Primary"><ul>{links}</ul></nav></header>'
    )


def site_footer(rng: random.Random, site_name: str) -> str:
    cols = "".join(
        f'<div class="footer-col"><h4>{esc(t)}</h4><ul>'
        + "".join(f'<li><a href="#">{esc(x)}</a></li>' for x in xs)
        + "</ul></div>"
        for t, xs in (
            ("Company", ("About", "Careers", "Press")),
            ("Legal", ("Privacy", "Terms", "Accessibility")),
            ("Support", ("Help center", "Contact", "Status")),
        )
    )
    return (
        f'<footer class="site-footer">{cols}'
        f'<p class="copyright">© 2026 {esc(site_name)}. A fictional site.</p></footer>'
    )


def article_body(rng: random.Random, paras: int = 4) -> str:
    """Ordinary editorial body content (with an <h2> or two)."""
    out = []
    for i in range(paras):
        if i and rng.random() < 0.4:
            out.append(f"<h2>{esc(pick(rng, ('Background', 'What changed', 'Details', 'Analysis', 'What comes next')))}</h2>")
        out.append(f"<p>{esc(paragraph(rng, rng.randrange(2, 5)))}</p>")
    return "".join(out)


def editorial_recommendations(rng: random.Random) -> str:
    """Non-commercial 'related reading' — a genuine false-positive trap, unannotated."""
    items = "".join(
        f'<li><a href="#">{esc(paragraph(rng, 1).rstrip("."))}</a></li>'
        for _ in range(rng.randrange(3, 6))
    )
    return (
        '<aside class="related-reading" aria-label="Related reading">'
        f"<h3>More from the newsroom</h3><ul>{items}</ul></aside>"
    )


# --------------------------------------------------------------------------- #
# Distractors (annotated in negative_distractors, never as promos)
# --------------------------------------------------------------------------- #
DistractorFn = Callable[[random.Random], tuple[str, Distractor]]
_DISTRACTORS: dict[str, DistractorFn] = {}


def _distractor(kind: str, elem_id: str, reason: str):
    def deco(render: Callable[[random.Random], str]) -> DistractorFn:
        def wrapped(rng: random.Random) -> tuple[str, Distractor]:
            html = render(rng)
            return html, Distractor(f"#{elem_id}", kind, reason)

        _DISTRACTORS[kind] = wrapped
        return wrapped

    return deco


@_distractor("cookie_notice", "cookie-notice",
             "Requests consent but does not market a product or offer")
def _cookie(rng: random.Random) -> str:
    return (
        '<div id="cookie-notice" class="cookie-banner" role="region" aria-label="Cookie notice">'
        "<p>We use cookies to run this site. Choose your preferences.</p>"
        '<button type="button">Accept</button>'
        '<button type="button">Reject</button>'
        '<a href="#">Manage settings</a></div>'
    )


@_distractor("login_form", "login-form",
             "Authenticates existing users; does not market anything")
def _login(rng: random.Random) -> str:
    return (
        '<form id="login-form" class="auth-form" action="#" onsubmit="return false" aria-label="Sign in">'
        "<h3>Sign in</h3>"
        '<label>Email<input type="email" name="email" autocomplete="username"></label>'
        '<label>Password<input type="password" name="password" autocomplete="current-password"></label>'
        '<button type="submit">Sign in</button>'
        '<a href="#">Forgot password?</a></form>'
    )


@_distractor("search_form", "search-form",
             "Site search input; no promotional intent")
def _search(rng: random.Random) -> str:
    return (
        '<form id="search-form" class="search" role="search" action="#" onsubmit="return false">'
        '<label for="q">Search</label>'
        '<input id="q" type="search" name="q" placeholder="Search the site">'
        '<button type="submit">Go</button></form>'
    )


@_distractor("user_comments", "comments",
             "Reader discussion; contains no marketing")
def _comments(rng: random.Random) -> str:
    rows = "".join(
        f'<li class="comment"><b>{esc(person(rng))}</b>'
        f"<p>{esc(paragraph(rng, 1))}</p></li>"
        for _ in range(rng.randrange(2, 5))
    )
    return f'<section id="comments" class="comments"><h3>Comments</h3><ul>{rows}</ul></section>'


@_distractor("author_bio", "author-bio",
             "Describes the author; not a promotion")
def _author(rng: random.Random) -> str:
    return (
        f'<aside id="author-bio" class="author"><h4>About {esc(person(rng))}</h4>'
        f"<p>{esc(person(rng))} covers {esc(product(rng))} trends from {esc(city(rng))}. "
        f"{esc(paragraph(rng, 1))}</p></aside>"
    )


@_distractor("share_buttons", "share-bar",
             "Social share controls; no product or offer")
def _share(rng: random.Random) -> str:
    btns = "".join(
        f'<button type="button" aria-label="Share on {esc(x)}">{esc(x[0])}</button>'
        for x in ("Threadit", "Chatterbox", "Linkpost", "Mailit")
    )
    return f'<div id="share-bar" class="share-bar" role="group" aria-label="Share">{btns}</div>'


@_distractor("legal_notice", "legal-notice",
             "Legal/terms text; informational only")
def _legal(rng: random.Random) -> str:
    return (
        '<section id="legal-notice" class="legal"><h4>Legal notice</h4>'
        "<p>This is a fictional website created for testing. Names, brands, and "
        "figures are invented and any resemblance to real entities is coincidental.</p></section>"
    )


@_distractor("site_announcement", "site-notice",
             "Operational announcement; markets no product, plan, or offer")
def _announce(rng: random.Random) -> str:
    msg = pick(rng, (
        "Scheduled maintenance this weekend may briefly affect the site.",
        "We've updated our community guidelines.",
        "Comments are now threaded for easier reading.",
        "The archive has moved to a new address.",
    ))
    return f'<div id="site-notice" class="announcement" role="status"><p>{esc(msg)}</p></div>'


@_distractor("contact_form", "contact-form",
             "Lets readers get in touch; no marketing")
def _contact(rng: random.Random) -> str:
    return (
        '<form id="contact-form" class="contact" action="#" onsubmit="return false" aria-label="Contact us">'
        "<h3>Contact us</h3>"
        '<label>Name<input type="text" name="name"></label>'
        '<label>Message<textarea name="message"></textarea></label>'
        '<button type="submit">Send</button></form>'
    )


@_distractor("pagination", "pager",
             "Navigation between pages of content; not promotional")
def _pager(rng: random.Random) -> str:
    n = rng.randrange(3, 7)
    links = "".join(f'<a href="#" {"aria-current=\"page\"" if i == 1 else ""}>{i}</a>' for i in range(1, n))
    return f'<nav id="pager" class="pagination" aria-label="Pagination">{links}<a href="#">Next</a></nav>'


@_distractor("table_of_contents", "toc",
             "In-page anchors to sections; not promotional")
def _toc(rng: random.Random) -> str:
    items = "".join(
        f'<li><a href="#">{esc(x)}</a></li>'
        for x in pick(rng, ((("Overview", "Setup", "Usage", "FAQ"),
                             ("Introduction", "Method", "Results", "Notes"))))
    )
    return f'<nav id="toc" class="toc" aria-label="Table of contents"><h4>On this page</h4><ul>{items}</ul></nav>'


DISTRACTOR_KINDS: tuple[str, ...] = tuple(sorted(_DISTRACTORS))


def render_distractor(rng: random.Random, kind: str) -> tuple[str, Distractor]:
    return _DISTRACTORS[kind](rng)
