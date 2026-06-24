/**
 * Collects unique href values from all anchor elements within the subtree.
 * Filters out empty, fragment-only (#), and javascript: hrefs.
 * Returns undefined when no valid links are found.
 */
export function extractLinkUrls(el: Element): string[] | undefined {
  const seen = new Set<string>();
  for (const anchor of Array.from(el.querySelectorAll("a[href]"))) {
    const href = anchor.getAttribute("href") ?? "";
    if (!href || href.startsWith("#") || href.startsWith("javascript:")) continue;
    seen.add(href);
  }
  return seen.size > 0 ? [...seen] : undefined;
}
