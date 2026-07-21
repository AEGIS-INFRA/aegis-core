"""Fictional copy pools and seeded content helpers.

All brands, products, people, and places here are invented. Nothing references a
real company, and no text is copyrighted third-party content. The generator pulls
from these pools through a seeded ``random.Random`` so a given seed always yields
the same page.

Helpers take the RNG explicitly (never module-global randomness) to keep
generation deterministic and thread-free.
"""

from __future__ import annotations

import html as _html
import random

# --------------------------------------------------------------------------- #
# Fictional entities
# --------------------------------------------------------------------------- #
BRANDS: tuple[str, ...] = (
    "NimbusCloud", "Fernwood Goods", "Orbita", "PaleBlue", "Cedarline",
    "Quokka Labs", "Vantablue", "Harborlight", "Meadowbyte", "Sundial",
    "Kestrel & Co", "Brightwell", "Tanglewood", "Northpeak", "Lumenary",
    "Driftwood Digital", "Coppertone Roasters", "Wildcard Studios", "Marrow",
    "Glasshouse", "Riverstone Bank", "Petalworks", "Zephyr Air", "Bramble",
    "Thornbury", "Halcyon", "Ironwood", "Saltmarsh", "Bluejay", "Veraline",
    "Foxglove", "Amberton", "Cindercup", "Delta Meridian", "Pinewax",
    "Everly", "Mossgrove", "Cobalt Row", "Silvine", "Tidewater Co",
)

PRODUCTS: tuple[str, ...] = (
    "cloud storage plan", "wireless earbuds", "standing desk", "meal kit",
    "running shoes", "project tracker", "electric kettle", "yoga mat",
    "password manager", "camera backpack", "cast-iron skillet", "e-reader",
    "smart thermostat", "noise-cancelling headset", "linen bedsheets",
    "budgeting app", "travel adapter", "mechanical keyboard", "coffee grinder",
    "hiking jacket", "language course", "robot vacuum", "resume builder",
    "fitness tracker", "office chair", "water bottle", "notebook set",
    "analytics dashboard", "meal-prep containers", "solar charger",
)

PEOPLE: tuple[str, ...] = (
    "Ada Merrin", "Tomas Vale", "Priya Anand", "Noah Blackwood", "Lena Frost",
    "Marcus Reid", "Ingrid Solheim", "Devon Park", "Sofia Marchetti",
    "Kwame Asante", "Hana Ito", "Oliver Grange", "Nadia Halloran", "Ruben Diaz",
    "Elise Fontaine", "Ravi Menon", "Cora Whitfield", "Sam Okafor",
)

CITIES: tuple[str, ...] = (
    "Port Alder", "Greyhaven", "New Fenwick", "Mistral Bay", "Ashford",
    "Copperfield", "Lakemont", "Rosewick", "Halden Cross", "Fairstead",
    "Silverpine", "Bexley Heath", "Norwold", "Cape Verity", "Elmridge",
)

# --------------------------------------------------------------------------- #
# Promotional wording, graded by how obvious the disclosure is (spec §wording).
# --------------------------------------------------------------------------- #
DISCLOSURES_EXPLICIT: tuple[str, ...] = (
    "Advertisement", "Ad", "Sponsored", "Sponsored content", "Paid content",
    "Promoted", "Paid partnership",
)
DISCLOSURES_SUBTLE: tuple[str, ...] = (
    "Sponsored by", "Partner content", "Brand partner", "Presented by",
    "In collaboration with", "Featured", "Recommended", "Our pick",
)
DISCLOSURES_AFFILIATE: tuple[str, ...] = (
    "Affiliate link", "We may earn a commission",
    "Contains affiliate links", "As an affiliate we earn from qualifying buys",
)

CTAS: tuple[str, ...] = (
    "Shop now", "Learn more", "Start free trial", "Subscribe", "Upgrade",
    "Get the deal", "Claim offer", "Download the guide", "Reserve your place",
    "Install the app", "Sign up free", "Buy now", "See plans", "Join today",
    "Get started", "Redeem code", "Book now", "Enter now", "Donate",
)

SCARCITY: tuple[str, ...] = (
    "Ends tonight", "Only 3 remaining", "Limited stock", "While supplies last",
    "Offer ends Sunday", "Last chance", "Almost gone", "Selling fast",
    "Today only", "24 hours left",
)

SOCIAL_PROOF: tuple[str, ...] = (
    "Popular choice", "Most customers choose this", "Join 12,000+ members",
    "Rated 4.8 by shoppers", "Trusted by teams everywhere", "Bestseller",
    "Editor's favorite", "Over 1M downloads",
)

CURRENCIES: tuple[tuple[str, str], ...] = (
    ("$", "USD"), ("£", "GBP"), ("€", "EUR"), ("A$", "AUD"), ("C$", "CAD"),
)

# Palettes for locally-generated SVG "creatives" — no external images.
GRADIENTS: tuple[tuple[str, str], ...] = (
    ("#4f46e5", "#06b6d4"), ("#db2777", "#f59e0b"), ("#059669", "#84cc16"),
    ("#7c3aed", "#ec4899"), ("#0ea5e9", "#22d3ee"), ("#ea580c", "#facc15"),
    ("#334155", "#64748b"), ("#be123c", "#fb7185"), ("#15803d", "#4ade80"),
)


def esc(text: str) -> str:
    """HTML-escape text for safe insertion into element bodies/attributes."""
    return _html.escape(str(text), quote=True)


def pick(rng: random.Random, pool):
    """Deterministically pick one element from a non-empty sequence."""
    return pool[rng.randrange(len(pool))]


def some(rng: random.Random, pool, k: int) -> list:
    """Pick ``k`` distinct elements (order deterministic)."""
    k = min(k, len(pool))
    return rng.sample(list(pool), k)


def brand(rng: random.Random) -> str:
    return pick(rng, BRANDS)


def product(rng: random.Random) -> str:
    return pick(rng, PRODUCTS)


def person(rng: random.Random) -> str:
    return pick(rng, PEOPLE)


def city(rng: random.Random) -> str:
    return pick(rng, CITIES)


def cta(rng: random.Random) -> str:
    return pick(rng, CTAS)


def price(rng: random.Random) -> str:
    """A formatted price like ``£24.99`` or ``$1,299``."""
    symbol, _code = pick(rng, CURRENCIES)
    if rng.random() < 0.4:
        whole = rng.randrange(5, 2000)
        return f"{symbol}{whole:,}"
    whole = rng.randrange(1, 400)
    cents = pick(rng, ("99", "95", "49", "00", "89"))
    return f"{symbol}{whole}.{cents}"


def discount(rng: random.Random) -> str:
    """A discount expression like ``Save 25%`` or ``-$40``."""
    if rng.random() < 0.6:
        pct = pick(rng, (10, 15, 20, 25, 30, 40, 50, 60, 70))
        return f"Save {pct}%"
    symbol, _ = pick(rng, CURRENCIES)
    return f"-{symbol}{pick(rng, (5, 10, 20, 40, 100))}"


def headline(rng: random.Random) -> str:
    """A short marketing headline referencing a fictional brand/product."""
    templates = (
        "Meet the new {brand} {product}",
        "{brand}: the {product} people love",
        "Upgrade your day with the {brand} {product}",
        "Why {city} chose the {brand} {product}",
        "The {product} that pays for itself",
        "{brand} — better {product}, less hassle",
    )
    t = pick(rng, templates)
    return t.format(brand=brand(rng), product=product(rng), city=city(rng))


def paragraph(rng: random.Random, sentences: int = 3) -> str:
    """Plain, non-promotional editorial filler (varied, not lorem ipsum)."""
    subjects = (
        "The research team", "Local residents", "Analysts", "The committee",
        "Volunteers", "Early users", "The report", "Organizers", "Engineers",
    )
    verbs = (
        "noted that", "found that", "argued that", "observed that",
        "confirmed that", "expect that", "reported that",
    )
    tails = (
        "the changes would take several months to assess",
        "the approach held up under closer scrutiny",
        "conditions varied widely between regions",
        "the results were consistent with earlier work",
        "more data would be needed before any conclusion",
        "the process was simpler than it first appeared",
        "attendance had grown steadily over the year",
    )
    out = []
    for _ in range(sentences):
        out.append(
            f"{pick(rng, subjects)} {pick(rng, verbs)} {pick(rng, tails)}."
        )
    return " ".join(out)


def svg_creative(rng: random.Random, width: int, height: int, label: str) -> str:
    """An inline gradient SVG standing in for an ad image — fully local."""
    a, b = pick(rng, GRADIENTS)
    gid = f"g{rng.randrange(100000)}"
    # No xmlns: inline SVG in HTML5 needs none, and omitting it keeps the corpus
    # free of any http(s) string so the "no external resources" check stays strict.
    return (
        f'<svg viewBox="0 0 {width} {height}" width="100%" '
        f'preserveAspectRatio="xMidYMid slice" role="img" '
        f'aria-label="{esc(label)}">'
        f'<defs><linearGradient id="{gid}" x1="0" y1="0" x2="1" y2="1">'
        f'<stop offset="0" stop-color="{a}"/>'
        f'<stop offset="1" stop-color="{b}"/></linearGradient></defs>'
        f'<rect width="{width}" height="{height}" fill="url(#{gid})"/>'
        f'<text x="50%" y="52%" fill="#ffffff" font-family="sans-serif" '
        f'font-size="{max(12, height // 6)}" text-anchor="middle" '
        f'dominant-baseline="middle">{esc(label)}</text></svg>'
    )
