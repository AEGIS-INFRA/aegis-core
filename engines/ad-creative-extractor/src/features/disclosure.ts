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

function checkNearbyDisclosure(node: Element): boolean {
  const prev = node.previousElementSibling;
  if (prev !== null && matchesDisclosure(prev.textContent ?? "")) return true;

  const next = node.nextElementSibling;
  if (next !== null && matchesDisclosure(next.textContent ?? "")) return true;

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
