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
  const explicitDisclosure = matchesDisclosure(node.textContent ?? "");
  const accessibilityLabel = matchesDisclosure(
    node.getAttribute("aria-label") ?? ""
  );
  const nearbyDisclosure = checkNearbyDisclosure(node);

  return { explicitDisclosure, accessibilityLabel, nearbyDisclosure };
}
