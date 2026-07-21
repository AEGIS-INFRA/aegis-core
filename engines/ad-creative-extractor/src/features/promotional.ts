import { readableText } from "./frame-content";

export interface PromotionalFeatures {
  ctaDensity: number;              // 0–1: saturates at 1.0 when CTA phrases are present
  recommendationLanguage: boolean; // recommendation-widget phrases detected
  promotionalLanguage: boolean;    // offer / urgency / social-proof phrasing
}

const CTA_PHRASES = [
  "buy now",
  "shop now",
  "shop",
  "install",
  "get started",
  "sign up",
  "subscribe",
  "download",
  "try free",
  "try now",
  "start free",
  "claim",
  "get a free",
  "free trial",
  "free quote",
  "learn more",
  "order now",
  "add to cart",
  // Booking, reservation and redemption verbs. Their absence was leaving
  // otherwise-promotional elements on a single signal: "Popular choice Book now"
  // scored 0.25 because "Book now" was not recognised as a call to action.
  "book now",
  "reserve your",
  "reserve now",
  "redeem",
  "see plans",
  "get the deal",
  "enter now",
  "enter to win",
  "join now",
  "upgrade now",
  "request a demo",
  "get a quote",
];

const REC_PHRASES = [
  "recommended for you",
  "you might like",
  "you might also like",
  "more like this",
  "suggested for you",
  "because you viewed",
  "people also viewed",
  "sponsored recommendations",
  "promoted stories",
];

/**
 * Offer, urgency and social-proof phrasing.
 *
 * Many promotions carry no disclosure at all — they are recognisable as
 * promotional because of how they talk, not because they are labelled. Over the
 * corpus this is the dominant residue after the vocabulary work in 12.1:
 * newsletter_promotion, discount_offer, social_proof_promotion,
 * limited_time_offer, coupon_offer, countdown_promotion and bundle_offer between
 * them account for several hundred instances with nothing to disclose.
 *
 * Grouped by rhetorical move rather than lumped together, so the list stays
 * auditable and a false positive is traceable to the family that caused it.
 */
const PROMO_PATTERN = new RegExp(
  [
    // Price and discount
    "\\b\\d{1,3}%\\s*off\\b",
    "\\bsave\\s+(?:up\\s+to\\s+)?[$€£]?\\d",
    "\\b(?:was|now|reg(?:ularly)?)\\s*[$€£]\\s*\\d",
    "\\bhalf\\s+price\\b",
    "\\bbuy\\s+one[, ]\\s*get\\s+one\\b",
    "\\bbogo\\b",
    "\\bfree\\s+shipping\\b",
    "\\b(?:promo|coupon|discount)\\s+code\\b",
    "\\buse\\s+code\\b",
    // Urgency and scarcity
    "\\blimited[- ]time\\b",
    "\\bwhile\\s+(?:stocks?|supplies)\\s+last\\b",
    "\\bends?\\s+(?:today|tonight|soon|in)\\b",
    "\\btoday\\s+only\\b",
    "\\bhurry\\b",
    "\\bonly\\s+\\d+\\s+(?:left|remaining|in\\s+stock)\\b",
    "\\blast\\s+chance\\b",
    "\\bdon'?t\\s+miss\\b",
    "\\bact\\s+(?:now|fast)\\b",
    // Social proof.
    //
    // Every pattern here previously missed real corpus copy by a character or
    // two, which is why social_proof_promotion sat at 23.4% while the concepts
    // were all nominally covered:
    //   "Bestseller"          - the separator in best[- ]seller is not optional
    //   "Popular choice"      - only "most popular" was listed
    //   "Join 12,000+ members"- [\d,]+ cannot consume the "+"
    //   "Over 1M downloads"   - "1M" is not [\d,]+, and downloads was not a noun
    //   "Editor's favorite"   - not covered at all
    // "selling point" is an idiom for an advantage, not a sales-volume claim —
    // "its best selling point" must not read as social proof.
    "\\b(?:best|top)[- ]?sell(?:er|ing)\\b(?!\\s+point)",
    "\\b(?:most\\s+popular|popular\\s+choice)\\b",
    "\\btrusted\\s+by\\b",
    // Counts allow thousands separators, a trailing "+", and K/M suffixes.
    "\\bjoin\\s+(?:over\\s+)?[\\d,]+[KM]?\\+?\\s+(?:customers|subscribers|members|readers|users)\\b",
    "\\bover\\s+[\\d,]+[KM]?\\+?\\s+(?:downloads|users|installs|customers|subscribers|members|readers)\\b",
    "\\brated\\s+\\d(?:\\.\\d)?\\s*(?:\\/\\s*5|stars?|out\\s+of)\\b",
    "\\b[\\d,]+[KM]?\\+?\\s+(?:happy\\s+)?(?:customers|reviews|subscribers|downloads|installs)\\b",
    // Editorially-adjacent endorsement. Kept in the weak promotional tier rather
    // than the disclosure vocabulary for the same reason the "pick" family was
    // dropped from 12.2: a genuine editorial block uses this language too. It
    // needs corroboration to cross, and an editorial container carries
    // editorial_marker_penalty which cancels it.
    "\\b(?:editors?'?s?|staff)\\s+(?:favou?rite|choice)\\b",
    // Prize and entry mechanics. "win" is anchored to a following article,
    // numeral or currency symbol so it cannot match "winter" or "winning bid".
    "\\bwin\\s+(?:a|an|the|\\d|[$€£])",
    "\\benter\\s+(?:before|to\\s+win|for\\s+a\\s+chance)",
    "\\bprize\\s+draw\\b",
    "\\bno\\s+purchase\\s+necessary\\b",
    // Subscription and lead capture
    "\\bnewsletter\\b",
    "\\bmailing\\s+list\\b",
    "\\bsign\\s+up\\s+(?:for|to)\\b",
    "\\bmembers?\\s+(?:save|only|get)\\b",
  ].join("|"),
  "i"
);

export function extractPromotionalFeatures(node: Element): PromotionalFeatures {
  // Frame-aware, same reasoning as the disclosure extractor (H3).
  const raw = readableText(node);
  const text = raw.toLowerCase();
  const matchCount = CTA_PHRASES.filter((phrase) => text.includes(phrase)).length;
  const ctaDensity = Math.min(1, matchCount);
  const recommendationLanguage = REC_PHRASES.some((phrase) => text.includes(phrase));
  const promotionalLanguage = PROMO_PATTERN.test(raw);

  return { ctaDensity, recommendationLanguage, promotionalLanguage };
}
