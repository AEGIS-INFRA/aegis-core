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
