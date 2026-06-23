export interface DisclosureFeatures {
  explicitDisclosure: boolean;  // disclosure keyword found in the node's visible text
  accessibilityLabel: boolean;  // aria-label on the node contains a disclosure keyword
  nearbyDisclosure: boolean;    // sibling or parent carries a disclosure label
}
