import type { AdCandidate } from "../contracts";

/**
 * Pairs a scored candidate with the DOM element it was derived from.
 * Internal to the detection layer — not part of the public API.
 */
export interface ScoredElement {
  candidate: AdCandidate;
  element: Element;
}

// Signals that originate from element attributes (not descendant text content).
// Any candidate carrying at least one of these is considered an "anchor" —
// a genuine ad-specific element rather than a generic ancestor that scored
// only because a descendant contains disclosure text.
const ATTRIBUTE_SIGNALS = new Set([
  "ad_attr_tokens",
  "cross_origin_iframe",
  "sticky_placement",
  "standard_ad_dimensions",
  "editorial_marker_penalty",
  "nav_or_header_penalty",
]);

export function isAnchorCandidate(candidate: AdCandidate): boolean {
  return candidate.signals.some(
    (s) => ATTRIBUTE_SIGNALS.has(s.name) && s.value > 0
  );
}

export function isAncestorOf(ancestor: Element, descendant: Element): boolean {
  let current: Element | null = descendant.parentElement;
  while (current !== null) {
    if (current === ancestor) return true;
    current = current.parentElement;
  }
  return false;
}

/**
 * Collapse a set of per-element candidates into one representative per
 * distinct ad creative.
 *
 * Algorithm:
 *  1. Split into anchors (attribute-based signals) and text-only candidates.
 *  2. Discard text-only candidates that have an anchor descendant — they scored
 *     because a child carried disclosure text, not because they are ad elements.
 *  3. Sort remaining candidates by score descending.
 *  4. Greedily assign representatives: skip a candidate if any already-selected
 *     representative is its DOM ancestor (it is already "covered").
 */
export function groupCandidates(scoredElements: ScoredElement[]): AdCandidate[] {
  if (scoredElements.length === 0) return [];

  const anchors = scoredElements.filter((se) => isAnchorCandidate(se.candidate));
  const textOnly = scoredElements.filter((se) => !isAnchorCandidate(se.candidate));

  // Drop text-only false-positive ancestors.
  const keptTextOnly = textOnly.filter(
    (outer) => !anchors.some((inner) => isAncestorOf(outer.element, inner.element))
  );

  const pool = [...anchors, ...keptTextOnly].sort(
    (a, b) => b.candidate.adLikelihood - a.candidate.adLikelihood
  );

  const representatives: ScoredElement[] = [];

  for (const se of pool) {
    // Skip this element if it shares a DOM ancestry line with any already-selected
    // representative — either the representative is an ancestor of this element,
    // or this element is an ancestor of the representative (both cases mean same creative).
    const inSameLineage = representatives.some(
      (rep) =>
        isAncestorOf(rep.element, se.element) ||
        isAncestorOf(se.element, rep.element)
    );
    if (!inSameLineage) {
      representatives.push(se);
    }
  }

  return representatives.map((se) => se.candidate);
}
