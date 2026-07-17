export interface DisclosureFeatures {
  explicitDisclosure: boolean;  // disclosure keyword found in the node's visible text
  accessibilityLabel: boolean;  // aria-label on the node contains a disclosure keyword
  nearbyDisclosure: boolean;    // sibling or parent carries a disclosure label
}

const DISCLOSURE_KEYWORDS = ["sponsored", "advertisement", "promoted"];

function matchesDisclosure(text: string): boolean {
  const lower = text.toLowerCase();
  return DISCLOSURE_KEYWORDS.some((kw) => lower.includes(kw));
}

// Disclosure labels are short inline elements, not large page sections.
const MAX_LABEL_TEXT_LENGTH = 80;

// News pages place bare "Advertisement" divider labels between content blocks,
// so an ad-slot label is often a sibling of the neighbouring editorial card too.
// A sibling label may only credit a node that is itself ad-sized: real creatives
// carry little of their own text (an empty iframe slot, or a compact native unit
// ~hundreds of chars), whereas an editorial section card runs to thousands.
// Calibration constant — revisit under ticket 11.3.
const MAX_NEARBY_CREDITED_TEXT_LENGTH = 500;

function isLabelLike(text: string): boolean {
  return text.trim().length <= MAX_LABEL_TEXT_LENGTH;
}

// A disclosure label "belongs to" the node when the node is itself a compact
// labeled element (e.g. a bare "Advertisement" div) or when a direct child is a
// short disclosure label (native-ad units place "Sponsored" as a child next to
// the creative body). A keyword buried deep in a large subtree — e.g. an ad slot
// nested inside an editorial section — does NOT count, which is what stops big
// editorial containers from inheriting a nested ad's disclosure text.
function hasOwnDisclosureLabel(node: Element): boolean {
  const ownText = node.textContent ?? "";
  if (isLabelLike(ownText)) return matchesDisclosure(ownText);

  for (const child of Array.from(node.children)) {
    const childText = child.textContent ?? "";
    if (isLabelLike(childText) && matchesDisclosure(childText)) return true;
  }
  return false;
}

function checkNearbyDisclosure(node: Element): boolean {
  // A parent explicitly labelled as an ad slot is strong evidence regardless of
  // the node's own size.
  const parent = node.parentElement;
  if (parent !== null && matchesDisclosure(parent.getAttribute("aria-label") ?? "")) return true;

  // A sibling divider label is only trustworthy for an ad-sized node; a large
  // editorial card that merely sits next to an "Advertisement" divider must not
  // inherit it.
  if ((node.textContent ?? "").trim().length > MAX_NEARBY_CREDITED_TEXT_LENGTH) return false;

  const prev = node.previousElementSibling;
  const prevText = prev?.textContent ?? "";
  if (isLabelLike(prevText) && matchesDisclosure(prevText)) return true;

  const next = node.nextElementSibling;
  const nextText = next?.textContent ?? "";
  if (isLabelLike(nextText) && matchesDisclosure(nextText)) return true;

  return false;
}

export function extractDisclosureFeatures(node: Element): DisclosureFeatures {
  const explicitDisclosure = hasOwnDisclosureLabel(node);
  const accessibilityLabel = matchesDisclosure(
    node.getAttribute("aria-label") ?? ""
  );
  const nearbyDisclosure = checkNearbyDisclosure(node);

  return { explicitDisclosure, accessibilityLabel, nearbyDisclosure };
}
