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

function isLabelLike(text: string): boolean {
  return text.trim().length <= MAX_LABEL_TEXT_LENGTH;
}

function checkNearbyDisclosure(node: Element): boolean {
  const prev = node.previousElementSibling;
  const prevText = prev?.textContent ?? "";
  if (isLabelLike(prevText) && matchesDisclosure(prevText)) return true;

  const next = node.nextElementSibling;
  const nextText = next?.textContent ?? "";
  if (isLabelLike(nextText) && matchesDisclosure(nextText)) return true;

  const parent = node.parentElement;
  if (parent !== null && matchesDisclosure(parent.getAttribute("aria-label") ?? "")) return true;

  return false;
}

export function extractDisclosureFeatures(node: Element): DisclosureFeatures {
  const explicitDisclosure = matchesDisclosure(node.textContent ?? "");
  const accessibilityLabel = matchesDisclosure(
    node.getAttribute("aria-label") ?? ""
  );
  const nearbyDisclosure = checkNearbyDisclosure(node);

  return { explicitDisclosure, accessibilityLabel, nearbyDisclosure };
}
