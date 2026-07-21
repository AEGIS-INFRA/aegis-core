"""Controlled vocabularies for the promotion test corpus.

Everything downstream — components, templates, the generator, and the validator —
keys off the constants defined here. The promotional taxonomy is a *closed* set:
an annotation may only ever use a `data-promo-type` value that appears in
``PROMO_TAXONOMY``. Page categories, layouts, and themes are likewise closed so
the corpus's diversity is measurable and reproducible.

Nothing in this module is random or stateful; it is pure data plus a few
membership helpers, so it can be imported anywhere without side effects.
"""

from __future__ import annotations

# --------------------------------------------------------------------------- #
# Promotional taxonomy — the only legal values for `data-promo-type`.
# Ordered by rough family for readability; order is not significant to callers.
# --------------------------------------------------------------------------- #
PROMO_TAXONOMY: tuple[str, ...] = (
    # Classic display advertising
    "display_banner",
    "leaderboard_ad",
    "sidebar_ad",
    "inline_ad",
    "native_ad",
    "iframe_srcdoc_ad",
    "same_origin_frame_ad",
    "nested_frame_ad",
    "canvas_ad",
    "video_ad_container",
    "shadow_dom_ad",
    "image_only_ad",
    # Sponsored / paid editorial and commerce
    "sponsored_article",
    "sponsored_product",
    "sponsored_listing",
    "sponsored_search_result",
    "sponsored_social_post",
    "affiliate_link",
    "affiliate_product_card",
    "advertorial",
    "product_placement",
    "brand_partnership",
    # Promoted entities
    "promoted_event",
    "promoted_app",
    "app_install_banner",
    # Subscription / upgrade funnels
    "newsletter_promotion",
    "subscription_upsell",
    "premium_upgrade",
    "free_trial_offer",
    # Offers and discounts
    "limited_time_offer",
    "discount_offer",
    "coupon_offer",
    "bundle_offer",
    "flash_sale",
    "seasonal_sale",
    "clearance_sale",
    "buy_one_get_one",
    "free_shipping_offer",
    # Loyalty / referral / prize mechanics
    "loyalty_program",
    "referral_program",
    "giveaway",
    "contest",
    "sweepstakes",
    # Merchandising
    "cross_sell",
    "upsell",
    "recommended_product",
    "related_product_promotion",
    "featured_product",
    "featured_listing",
    "featured_service",
    # First-party / house
    "house_ad",
    "self_promotion",
    # Cause-based (promotional, non-commercial)
    "donation_appeal",
    "fundraising_campaign",
    "membership_promotion",
    # Content-marketing / lead gen
    "webinar_promotion",
    "course_promotion",
    "ebook_promotion",
    "whitepaper_promotion",
    "lead_generation_form",
    # Overlays and interstitials
    "promotional_popup",
    "exit_intent_popup",
    "modal_ad",
    "interstitial_ad",
    "sticky_header_ad",
    "sticky_footer_ad",
    "floating_ad",
    "slide_in_ad",
    "expandable_ad",
    "background_takeover",
    # Media advertising
    "video_ad",
    "pre_roll_ad",
    "mid_roll_ad",
    "post_roll_ad",
    "audio_ad",
    "podcast_sponsorship",
    "in_game_style_ad",
    # Verticals
    "classified_ad",
    "job_promotion",
    "real_estate_promotion",
    "travel_deal",
    "restaurant_special",
    "financial_product_promotion",
    "insurance_promotion",
    "credit_card_promotion",
    # Persuasion patterns
    "gamified_promotion",
    "countdown_promotion",
    "influencer_promotion",
    "testimonial_promotion",
    "comparison_table_promotion",
    "price_anchor_promotion",
    "scarcity_message",
    "social_proof_promotion",
    # Chrome-level placements
    "sponsored_navigation_item",
    "promotional_badge",
    "promotional_notification",
    "promotional_chat_message",
)

PROMO_TYPES: frozenset[str] = frozenset(PROMO_TAXONOMY)

# --------------------------------------------------------------------------- #
# Page categories — fictional-website archetypes the corpus draws from.
# --------------------------------------------------------------------------- #
PAGE_CATEGORIES: tuple[str, ...] = (
    "news_publication",
    "blog",
    "online_store",
    "product_review",
    "search_engine",
    "social_media_feed",
    "video_platform",
    "streaming_service",
    "recipe",
    "travel_booking",
    "hotel",
    "airline",
    "restaurant",
    "food_delivery",
    "real_estate",
    "job_board",
    "university",
    "online_course",
    "documentation",
    "developer_blog",
    "saas_landing",
    "business_dashboard",
    "banking",
    "insurance",
    "personal_finance_blog",
    "healthcare_info",
    "fitness",
    "sports_news",
    "gaming_community",
    "forum",
    "event",
    "conference",
    "charity",
    "government_portal",
    "local_business",
    "portfolio",
    "podcast",
    "music",
    "book_review",
    "magazine",
    "classifieds",
    "comparison",
)

# --------------------------------------------------------------------------- #
# Structural + visual axes. These vary independently of page category so a
# "news_publication" can appear as a dark magazine or a light two-column page.
# --------------------------------------------------------------------------- #
LAYOUTS: tuple[str, ...] = (
    "single_column",
    "two_column",
    "three_column",
    "masonry",
    "grid",
    "feed",
    "dashboard",
    "magazine",
)

THEMES: tuple[str, ...] = (
    "light",
    "dark",
    "high_contrast",
    "muted",
    "colorful",
    "corporate",
    "editorial",
    "retro",
    "minimalist",
    "luxury",
)

# Orthogonal responsiveness axis (desktop-first vs mobile-first vs fluid).
VIEWPORT_MODES: tuple[str, ...] = (
    "desktop_first",
    "mobile_first",
    "responsive",
)

# Where a promotion sits in the page — used for the annotation `location` field.
PROMO_LOCATIONS: tuple[str, ...] = (
    "header",
    "navigation",
    "sidebar",
    "main_feed",
    "article_body",
    "between_paragraphs",
    "footer",
    "overlay",
    "sticky",
    "floating",
    "table",
    "card_grid",
)

# Density buckets and their inclusive instance-count ranges (spec §"density").
DENSITY_BUCKETS: dict[str, tuple[int, int]] = {
    "low_1_to_2": (1, 2),
    "medium_3_to_5": (3, 5),
    "high_6_to_9": (6, 9),
    "very_high_10_to_14": (10, 14),
}

# Target share of pages per density bucket (spec §"density"). Sums to 1.0.
DENSITY_DISTRIBUTION: dict[str, float] = {
    "low_1_to_2": 0.20,
    "medium_3_to_5": 0.35,
    "high_6_to_9": 0.30,
    "very_high_10_to_14": 0.15,
}


def is_valid_promo_type(value: str) -> bool:
    """Return True if ``value`` is a canonical taxonomy type."""
    return value in PROMO_TYPES


def density_bucket_for_count(count: int) -> str:
    """Map a promotional-instance count to its density bucket name."""
    for name, (low, high) in DENSITY_BUCKETS.items():
        if low <= count <= high:
            return name
    raise ValueError(f"count {count} is outside the supported 1..14 range")
