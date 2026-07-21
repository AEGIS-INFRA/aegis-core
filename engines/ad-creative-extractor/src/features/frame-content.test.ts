/**
 * Element-boundary preservation in readable text.
 *
 * The bug this guards against is subtle and was measured twice before being
 * understood: textContent concatenates across element boundaries, and every
 * disclosure and promotional pattern is \b-anchored, so a term at the end of one
 * element and a word at the start of the next fuse into a single token that
 * matches nothing. Found first inside frames (iframe_srcdoc_ad stuck at 52.9%),
 * then in the host DOM, where fixing it moved corpus accuracy 77.8% -> 85.9%.
 */
import { describe, it, expect } from "vitest";
import { readableText } from "./frame-content";
import { extractDisclosureFeatures } from "./disclosure";

function mount(html: string): Element {
  document.body.innerHTML = `<div id="probe">${html}</div>`;
  return document.getElementById("probe")!;
}

describe("readableText — element boundaries become whitespace", () => {
  it("separates adjacent block elements", () => {
    const el = mount("<h3>Join our newsletter</h3><p>Editor's favorite</p>");
    expect(readableText(el)).toBe("Join our newsletter Editor's favorite");
    // textContent would give "Join our newsletterEditor's favorite".
    expect(el.textContent).not.toContain("newsletter Editor");
  });

  it("keeps a trailing keyword matchable when the next element starts a word", () => {
    const el = mount("<span>Advertisement</span><h3>Northsound</h3>");
    expect(extractDisclosureFeatures(el).explicitDisclosure).toBe(true);
  });

  it("does not invent separators inside a single text run", () => {
    const el = mount("Advertisement");
    expect(readableText(el)).toBe("Advertisement");
  });

  it("merges host text and frame text with a separator", () => {
    document.body.innerHTML =
      '<iframe id="f" srcdoc="&lt;p&gt;Sponsored&lt;/p&gt;"></iframe>';
    const el = document.getElementById("f")!;
    expect(readableText(el).trim()).toBe("Sponsored");
  });
});

describe("readableText — author description attributes", () => {
  it("reads a disclosure out of an image alt", () => {
    // The whole image_only_ad population looked like this: no text at all, the
    // disclosure sitting in alt, scoring 0.28 because nothing read it.
    const el = mount('<img alt="Advertisement - Save 60% on a camera backpack">');
    expect(extractDisclosureFeatures(el).explicitDisclosure).toBe(true);
  });

  it("reads alt from a descendant image, not just the element itself", () => {
    const el = mount('<div><img alt="Sponsored - Northsound"></div>');
    expect(extractDisclosureFeatures(el).explicitDisclosure).toBe(true);
  });

  it("reads title on the element itself", () => {
    document.body.innerHTML = '<span id="t" title="Advertisement">x</span>';
    expect(readableText(document.getElementById("t")!)).toContain("Advertisement");
  });

  it("reads alt/title on the node and on descendant images only", () => {
    // Deliberately NOT a deep sweep of every descendant title: that would pull
    // in tooltips from unrelated controls inside a large container.
    const el = mount('<button title="Sponsored">go</button>');
    expect(readableText(el)).not.toContain("Sponsored");
  });

  it("does not fold aria-label into the general text", () => {
    // aria-label is scored separately as accessibilityLabel; including it here
    // would credit the same words twice.
    document.body.innerHTML = '<div id="a" aria-label="Sponsored">plain copy</div>';
    const el = document.getElementById("a")!;
    expect(readableText(el)).not.toContain("Sponsored");
    expect(extractDisclosureFeatures(el).accessibilityLabel).toBe(true);
  });
});
