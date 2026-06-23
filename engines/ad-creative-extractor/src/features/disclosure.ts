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

export function extractDisclosureFeatures(node: Element): DisclosureFeatures {
  const explicitDisclosure = matchesDisclosure(node.textContent ?? "");
  const accessibilityLabel = matchesDisclosure(
    node.getAttribute("aria-label") ?? ""
  );

  return { explicitDisclosure, accessibilityLabel, nearbyDisclosure: false };
}
