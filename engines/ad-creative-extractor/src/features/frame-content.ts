/**
 * Frame-aware text reading (ticket H3).
 *
 * An advertisement served in a frame keeps its disclosure and its copy *inside*
 * the frame document. Reading only `element.textContent` on the host returns the
 * empty string, so every text-based signal — disclosure, promotional language,
 * CTA — sees nothing and the frame scores on attributes alone.
 *
 * Measured over the 300-page corpus this was the worst-performing construct of
 * any root tag: 29 of 32 iframe-rooted promotions missed, a 90.6% miss rate,
 * against 1.7% for `<aside>` and 0% for `<figure>`.
 *
 * Two sources of frame text, in order of availability:
 *
 *   1. `srcdoc` — the document travels in the attribute itself, so it is readable
 *      synchronously with no navigation and no same-origin question. This covers
 *      the srcdoc and nested-frame cases.
 *   2. `contentDocument` — readable only for a same-origin frame that has loaded,
 *      and throws on a cross-origin one. Wrapped in a try/catch: a cross-origin
 *      frame legitimately yields nothing, which is the D1 position (record the
 *      limitation, never fake the content).
 *
 * Cross-origin frames are deliberately unchanged. Their content is inaccessible
 * by design and `cross_origin_iframe` already scores them on that basis.
 */

/** Cap on frame text pulled into scoring, mirroring the DOM extractor's 2000. */
const MAX_FRAME_TEXT = 2000;

/**
 * Strip markup from an HTML string without executing it or attaching it to the
 * live document. `DOMParser` is used when available; the regex fallback exists
 * for environments that lack it.
 */
function htmlToText(html: string): string {
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const body = doc.body;
    if (body === null) return "";
    // Join text nodes with a space rather than reading `textContent` directly.
    // textContent concatenates across element boundaries, so
    // "<p>Advertisement</p><h3>Northsound</h3>" collapses to
    // "AdvertisementNorthsound" — which destroys the word boundary the
    // disclosure patterns depend on and silently stops "Advertisement"
    // matching. This was measured: it held iframe_srcdoc_ad at 52.9%.
    const parts: string[] = [];
    const walker = doc.createTreeWalker(body, 4 /* NodeFilter.SHOW_TEXT */);
    let n = walker.nextNode();
    while (n !== null) {
      const t = (n.nodeValue ?? "").trim();
      if (t !== "") parts.push(t);
      n = walker.nextNode();
    }
    return parts.join(" ");
  } catch {
    return html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ");
  }
}

/**
 * The body element of a frame's own document, or null when there is nothing
 * readable — not a frame, an empty frame, or a cross-origin one.
 *
 * Returned as an `Element` so the existing subtree extractors
 * (`extractDomText` / `extractLinkUrls` / `extractImageRefs`) can be pointed at
 * it unchanged; they only ever call `textContent` and `querySelectorAll`.
 *
 * For `srcdoc` the document is parsed detached, so nothing is executed and
 * nothing is attached to the live page. Never throws.
 */
export function frameRoot(node: Element): Element | null {
  if (node.tagName !== "IFRAME" && node.tagName !== "FRAME") return null;

  const srcdoc = node.getAttribute("srcdoc");
  if (srcdoc !== null && srcdoc !== "") {
    try {
      const doc = new DOMParser().parseFromString(srcdoc, "text/html");
      return doc.body ?? null;
    } catch {
      return null;
    }
  }

  try {
    return (node as HTMLIFrameElement).contentDocument?.body ?? null;
  } catch {
    // Cross-origin: inaccessible by design (D1).
    return null;
  }
}

/**
 * Text carried inside a frame element, or "" for anything that is not a readable
 * frame. Never throws.
 */
export function frameText(node: Element): string {
  if (node.tagName !== "IFRAME" && node.tagName !== "FRAME") return "";

  const srcdoc = node.getAttribute("srcdoc");
  if (srcdoc !== null && srcdoc !== "") {
    return htmlToText(srcdoc).replace(/\s+/g, " ").trim().slice(0, MAX_FRAME_TEXT);
  }

  try {
    // Throws a SecurityError for cross-origin frames; returns null before load.
    const doc = (node as HTMLIFrameElement).contentDocument;
    const text = doc?.body?.textContent ?? "";
    return text.replace(/\s+/g, " ").trim().slice(0, MAX_FRAME_TEXT);
  } catch {
    return "";
  }
}

/**
 * The text a signal should read for `node`: its own subtree, plus the frame
 * document when the node is a readable frame.
 *
 * Every text-based feature extractor goes through this rather than reading
 * `textContent` directly, so frame awareness is added in one place instead of
 * being reimplemented per signal.
 */
/**
 * An element's own text, with element boundaries preserved as whitespace.
 *
 * `textContent` concatenates across boundaries, so
 * `<h3>Join our newsletter</h3><p>Editor's favorite</p>` collapses to
 * "Join our newsletterEditor's favorite". Every disclosure and promotional
 * pattern is `\b`-anchored, and there is no word boundary between "newsletter"
 * and "Editor" — so the term silently stops matching.
 *
 * This was first found inside frames, where it held `iframe_srcdoc_ad` at 52.9%.
 * It affects the host DOM identically and suppresses signals across the whole
 * corpus: of 403 missed instances, 243 fired exactly one signal, and the sample
 * was dominated by run-on text of precisely this shape.
 */
function ownText(node: Element): string {
  const doc = node.ownerDocument;
  if (doc === null) return node.textContent ?? "";

  const parts: string[] = [];
  const walker = doc.createTreeWalker(node, 4 /* NodeFilter.SHOW_TEXT */);
  let n = walker.nextNode();
  while (n !== null) {
    const t = (n.nodeValue ?? "").trim();
    if (t !== "") parts.push(t);
    n = walker.nextNode();
  }
  return parts.join(" ");
}

/**
 * Author-supplied description attributes carried by the element or its images.
 *
 * An image-only creative has no text at all — the whole message is the bitmap,
 * and the only readable description is `alt`. Measured over the corpus, every
 * missed `image_only_ad` carried a disclosure in exactly that place:
 * `alt="Advertisement - Save 60% on camera backpack from Harborlight"`, scoring
 * 0.28 because nothing read it.
 *
 * `aria-label` is deliberately excluded here — it is already scored separately as
 * `accessibilityLabel`, and including it in the general text would credit the same
 * words twice.
 */
function descriptionAttributes(node: Element): string {
  const parts: string[] = [];
  const own = (n: Element): void => {
    for (const attr of ["alt", "title"]) {
      const v = n.getAttribute(attr);
      if (v !== null && v.trim() !== "") parts.push(v.trim());
    }
  };
  own(node);
  // Descendant images: a card whose creative is an <img> keeps its description
  // on the image rather than on the card.
  for (const img of Array.from(node.querySelectorAll("img[alt], img[title]"))) {
    own(img);
  }
  return parts.join(" ");
}

export function readableText(node: Element): string {
  return [ownText(node), frameText(node), descriptionAttributes(node)]
    .filter((s) => s !== "")
    .join(" ");
}

/**
 * The text a *scoring signal* should read for `node` — its own creative content,
 * bounded so a large page-section container does not accumulate promotional
 * phrasing from many unrelated descendants.
 *
 * This is the SFGATE editorial-card failure: on a real news homepage, a big
 * section that merely *encloses* a nested ad (or an "Advertisement" divider)
 * flattens to thousands of characters, and reading that whole subtree lit up
 * `explicit_disclosure_label`, `promotional_language` and `cta_density` on the
 * editorial container — 5 clean detections became 17 with editorial articles
 * scoring above the real ads. The corpus never caught it because synthetic promos
 * scope their disclosure to the ad root; real pages scatter it.
 *
 * What still counts regardless of size, because each is itself bounded to one
 * creative: the node's frame document, and (when creative-sized) its own text and
 * description attributes. Above the cap only the node's own `alt`/`title` are
 * read — never a nested ad's.
 *
 * `readableText` (whole subtree) is unchanged and still used by *extraction*,
 * where capturing everything inside the detected element is correct.
 */
const MAX_CREATIVE_TEXT_LENGTH = 1200;

export function creativeText(node: Element): string {
  const parts: string[] = [];

  const frame = frameText(node);
  if (frame !== "") parts.push(frame);

  const own = ownText(node);
  if (own.trim().length <= MAX_CREATIVE_TEXT_LENGTH) {
    if (own !== "") parts.push(own);
    const desc = descriptionAttributes(node);
    if (desc !== "") parts.push(desc);
  } else {
    // Large container: only its own alt/title, never a descendant's.
    for (const attr of ["alt", "title"]) {
      const v = node.getAttribute(attr);
      if (v !== null && v.trim() !== "") parts.push(v.trim());
    }
  }

  return parts.join(" ");
}
