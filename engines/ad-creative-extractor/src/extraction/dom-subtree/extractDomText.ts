const MAX_DOM_TEXT_LENGTH = 2000;

/**
 * Returns the visible text content of an element: whitespace collapsed,
 * leading/trailing stripped, truncated to MAX_DOM_TEXT_LENGTH characters.
 * Returns undefined when the element has no meaningful text.
 */
export function extractDomText(el: Element): string | undefined {
  const raw = el.textContent ?? "";
  const normalized = raw.replace(/\s+/g, " ").trim();
  if (normalized.length === 0) return undefined;
  return normalized.length <= MAX_DOM_TEXT_LENGTH
    ? normalized
    : normalized.slice(0, MAX_DOM_TEXT_LENGTH);
}
