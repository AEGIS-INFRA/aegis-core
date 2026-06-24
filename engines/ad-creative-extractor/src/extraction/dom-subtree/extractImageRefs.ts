/**
 * Collects unique src values from all img elements within the subtree.
 * Skips data: URIs (too large for metadata) and empty src attributes.
 * Returns undefined when no valid image refs are found.
 */
export function extractImageRefs(el: Element): string[] | undefined {
  const seen = new Set<string>();
  for (const img of Array.from(el.querySelectorAll("img[src]"))) {
    const src = img.getAttribute("src") ?? "";
    if (!src || src.startsWith("data:")) continue;
    seen.add(src);
  }
  return seen.size > 0 ? [...seen] : undefined;
}
