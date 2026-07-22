import { creativeText } from "./frame-content";

export interface DisclosureFeatures {
  explicitDisclosure: boolean;  // disclosure keyword found in the node's visible text
  accessibilityLabel: boolean;  // aria-label on the node contains a disclosure keyword
  nearbyDisclosure: boolean;    // sibling or parent carries a disclosure label
  weakDisclosure: boolean;      // commercial-placement wording, not a legal disclosure
}

/**
 * Explicit paid-placement disclosures.
 *
 * These are drawn from real disclosure convention, not from the test corpus:
 * "Paid partnership" is Instagram's label, "We may earn a commission" and
 * "As an affiliate we earn from qualifying purchases" are standard FTC affiliate
 * wording, and "Presented by" / "Brought to you by" are long-standing broadcast
 * and publishing sponsorship formulas. The corpus verifies the list; it is not
 * the source of it.
 *
 * Word-boundary matching is mandatory rather than stylistic. The single commonest
 * disclosure in the wild is the bare word "Ad", and a substring test for it
 * matches "re-a-d", "downlo-ad", "he-ad-line", "bro-ad-cast" and "-Ad-vice" —
 * trading a recall win for a precision collapse. Every term is therefore anchored
 * with \b.
 */
const DISCLOSURE_PATTERN = new RegExp(
  "\\b(?:" +
    [
      // Direct ad labels
      "ads?",
      "advert(?:isement|ising)?s?",
      "advertorial",
      "sponsored(?:\\s+(?:by|content|post|listing))?",
      "sponsor(?:ed)?\\s+message",
      "promoted(?:\\s+(?:by|content|post))?",
      // Paid-placement formulas
      "paid\\s+(?:partnership|content|post|promotion|placement|advertisement)",
      "presented\\s+by",
      "brought\\s+to\\s+you\\s+by",
      "in\\s+partnership\\s+with",
      "brand\\s+partner",
      "partner\\s+(?:content|post|offer)",
      "commissioned\\s+by",
      // Affiliate disclosure (FTC-style)
      "affiliate\\s+links?",
      "contains\\s+affiliate",
      "as\\s+an\\s+affiliate",
      "earns?\\s+from\\s+qualifying",
      "(?:may\\s+)?earn\\s+a\\s+commission",
      "commission\\s+from",
    ].join("|") +
    ")\\b",
  "i"
);

function matchesDisclosure(text: string): boolean {
  return DISCLOSURE_PATTERN.test(text);
}

/**
 * Weak commercial-placement wording (ticket 12.2).
 *
 * These label paid or promoted placement in practice — "Featured", "Recommended",
 * "Our pick", "Members save" — but unlike the strong list they also occur
 * constantly in ordinary non-promotional UI: a featured article, a recommended
 * setting, a subscribe button on a newsletter the reader already wants.
 *
 * They are therefore scored as a separate, lower-weighted signal that cannot
 * reach the detection threshold alone. It has to be corroborated by an ad
 * attribute, a call to action, or promotional phrasing before the element is
 * treated as promotional. Scoring these at the strong +0.45 would flood the
 * detector with false positives from ordinary page furniture.
 */
// Written as a literal rather than assembled from strings: the strong pattern
// above needs "\\b" to survive the string layer, and mixing the two conventions
// in one file is how a silently-broken "\b" (a backspace character, matching
// nothing) gets introduced.
const WEAK_DISCLOSURE_PATTERN =
  /\b(?:featured(?:\s+(?:listing|product|partner))?|recommended(?:\s+for\s+you)?|members?\s+save|special\s+offer|today'?s\s+special|exclusive\s+offer|classified|support\s+our\s+work|giveaway|promotion)\b/i;

/**
 * Offer labels (ticket H7).
 *
 * A third tier, found by investigating why 61% of `<section>`-rooted promotions
 * were missed while `<aside>` and `<figure>` were detected almost perfectly. The
 * root tag turned out to be a proxy for promotional family: `<aside>` carries the
 * classic display ads with conventional disclosures, `<section>` carries the offer
 * and subscription families. All 279 missed sections *did* carry a disclosure —
 * the vocabulary simply had no term for it.
 *
 * These name the offer rather than declaring the placement paid, which is why they
 * belong in the weak tier alongside 12.2 rather than with the legal disclosures in
 * 12.1: they need corroboration before an element is called promotional.
 *
 * `subscribe` is deliberately included and is the riskiest term here — it is an
 * ordinary UI action as often as a promotion. It was excluded in 12.2 for that
 * reason and admitted now as a product decision: a publisher's own newsletter box
 * is first-party promotion. Sale words are qualified (`seasonal sale`, `on sale`)
 * rather than matching a bare "sale", which appears in "sales team" and "for sale".
 */
const OFFER_LABEL_PATTERN =
  /\b(?:subscribe|subscription|save\s+(?:today|now)|(?:seasonal|summer|winter|spring|holiday|flash|clearance|closing[- ]down)\s+sale|on\s+sale\s+now|clearance|upgrade\s+(?:your|to|now|today)|premium\s+upgrade|free\s+(?:trial|webinar|whitepaper|ebook|e-book|guide|download|sample|quote|consultation|demo)|refer\s+a\s+friend|referral\s+(?:program|bonus)|loyalty\s+(?:program|rewards)|earn\s+(?:points|rewards)|bundle\s+(?:deal|offer|and\s+save)|coupon|promo\s+code|daily\s+deal|deal\s+of\s+the\s+(?:day|week))\b/i;

function matchesWeakDisclosure(text: string): boolean {
  return WEAK_DISCLOSURE_PATTERN.test(text) || OFFER_LABEL_PATTERN.test(text);
}

// Disclosure labels are short inline elements, not large page sections.
const MAX_LABEL_TEXT_LENGTH = 80;

// A disclosure label is a text holder. An advertisement — however compact — is a
// composite: it offers the user somewhere to go. Requiring the absence of any
// interactive descendant is what separates the two, and unlike a length cap it
// does not get less true as ad copy gets shorter.
const INTERACTIVE_SELECTOR =
  "a,button,input,select,textarea,[role='button'],[role='link']";

// Labels are leaf-ish. One wrapper element (an icon, an <em>) is plausible; a
// structured card is not.
const MAX_LABEL_CHILD_ELEMENTS = 1;

function isLabelLike(text: string): boolean {
  return text.trim().length <= MAX_LABEL_TEXT_LENGTH;
}

/**
 * Is `el` shaped like a disclosure label, rather than being a small advertisement?
 *
 * Length alone is the wrong test: a compact ad also fits under 80 characters, so
 * the old check credited an ad's innocent neighbour with the ad's own disclosure.
 * Measured over the 300-page corpus, that single confusion produced every one of
 * the 83 false positives — including 17 <script> elements.
 *
 * The corpus separates the two populations cleanly: genuine labels are childless
 * <span>s of 2-17 characters with no interactive descendant, while the ads that
 * were being mistaken for them carry 2-4 child elements and, in 83 cases out of
 * 83, a call to action.
 */
function isDisclosureLabelElement(el: Element): boolean {
  const text = el.textContent ?? "";
  if (!isLabelLike(text) || !matchesDisclosure(text)) return false;
  if (el.childElementCount > MAX_LABEL_CHILD_ELEMENTS) return false;
  return el.querySelector(INTERACTIVE_SELECTOR) === null;
}

function checkNearbyDisclosure(node: Element): boolean {
  const prev = node.previousElementSibling;
  if (prev !== null && isDisclosureLabelElement(prev)) return true;

  const next = node.nextElementSibling;
  if (next !== null && isDisclosureLabelElement(next)) return true;

  // A parent's aria-label describes the whole container, so it only transfers to
  // a child when the container holds exactly one thing. Previously this path had
  // no guard of any kind: every child of a labelled section inherited +0.45, and
  // the false-positive count scaled with the number of children. Removing the
  // path entirely costs nothing on the corpus, but a single-ad wrapper
  // (<div aria-label="Sponsored"><iframe/></div>) is a real pattern worth keeping.
  const parent = node.parentElement;
  if (
    parent !== null &&
    parent.childElementCount === 1 &&
    matchesDisclosure(parent.getAttribute("aria-label") ?? "")
  ) {
    return true;
  }

  return false;
}

export function extractDisclosureFeatures(node: Element): DisclosureFeatures {
  // Frame- and size-aware: reads the node's own creative content, not the
  // flattened subtree of a large container (H3 for frames; SFGATE size gate).
  const text = creativeText(node);
  const explicitDisclosure = matchesDisclosure(text);
  const accessibilityLabel = matchesDisclosure(
    node.getAttribute("aria-label") ?? ""
  );
  const nearbyDisclosure = checkNearbyDisclosure(node);
  // Only meaningful when no strong disclosure was found — otherwise the strong
  // signal already covers the element and this would double-count the same text.
  const weakDisclosure =
    !explicitDisclosure &&
    !accessibilityLabel &&
    !nearbyDisclosure &&
    matchesWeakDisclosure(text);

  return { explicitDisclosure, accessibilityLabel, nearbyDisclosure, weakDisclosure };
}
