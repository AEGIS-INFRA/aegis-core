import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractDomSubtree } from "./DomSubtreeExtractor";
import type { AdCandidate } from "../../contracts";

const fixturesDir = join(__dirname, "../../../test/fixtures");

function makeCandidate(overrides: Partial<AdCandidate> = {}): AdCandidate {
  return {
    candidateId: "test-cand",
    adLikelihood: 0.9,
    accessMode: "dom_subtree_accessible",
    bounds: { x: 0, y: 0, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "div", discoveredAtEpochMs: 0 },
    ...overrides,
  };
}

describe("extractDomSubtree", () => {
  it("returns snapshotType dom_text_and_image", () => {
    const el = document.createElement("div");
    el.textContent = "Buy now";
    const snap = extractDomSubtree(makeCandidate(), el);
    expect(snap.snapshotType).toBe("dom_text_and_image");
  });

  it("populates domText from element text content", () => {
    const el = document.createElement("div");
    el.innerHTML = "<span>Sponsored</span>\n<p>Great deal</p>";
    const snap = extractDomSubtree(makeCandidate(), el);
    expect(snap.domText).toBe("Sponsored Great deal");
  });

  it("populates linkUrls when anchors are present", () => {
    const el = document.createElement("div");
    el.innerHTML = `<a href="https://example.com/landing">Shop</a>`;
    const snap = extractDomSubtree(makeCandidate(), el);
    expect(snap.linkUrls).toEqual(["https://example.com/landing"]);
  });

  it("populates imageRefs when imgs are present", () => {
    const el = document.createElement("div");
    el.innerHTML = `<img src="/ads/banner.jpg" alt="ad">`;
    const snap = extractDomSubtree(makeCandidate(), el);
    expect(snap.imageRefs).toEqual(["/ads/banner.jpg"]);
  });

  it("omits domText when element has no text", () => {
    const el = document.createElement("div");
    const snap = extractDomSubtree(makeCandidate(), el);
    expect(snap.domText).toBeUndefined();
  });

  it("omits linkUrls when there are no valid anchors", () => {
    const el = document.createElement("div");
    el.textContent = "Ad copy";
    const snap = extractDomSubtree(makeCandidate(), el);
    expect(snap.linkUrls).toBeUndefined();
  });

  it("privacy flags are safe by default", () => {
    const el = document.createElement("div");
    el.textContent = "Ad copy";
    const snap = extractDomSubtree(makeCandidate(), el);
    expect(snap.privacy.containsRawDom).toBe(false);
    expect(snap.privacy.containsScreenshot).toBe(false);
  });

  it("preserves candidateId and bounds from the candidate", () => {
    const el = document.createElement("div");
    el.textContent = "Ad";
    const candidate = makeCandidate({
      candidateId: "cand-xyz",
      bounds: { x: 10, y: 20, width: 300, height: 250 },
    });
    const snap = extractDomSubtree(candidate, el);
    expect(snap.candidateId).toBe("cand-xyz");
    expect(snap.bounds).toEqual({ x: 10, y: 20, width: 300, height: 250 });
  });
});

// ---------------------------------------------------------------------------
// Fixture: sponsored native card — golden assertions
// ---------------------------------------------------------------------------
describe("extractDomSubtree — sponsored-card fixture", () => {
  let sponsoredCard: Element;

  beforeEach(() => {
    const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
    const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
    document.body.innerHTML = body.replace(
      /(<iframe[^>]*)\bsrc="[^"]*"/gi,
      '$1src="about:blank"'
    );
    sponsoredCard = document.querySelector("#sponsored-card")!;
  });

  it("fixture element is present", () => {
    expect(sponsoredCard).not.toBeNull();
  });

  it("snapshotType is dom_text_and_image", () => {
    const snap = extractDomSubtree(makeCandidate(), sponsoredCard);
    expect(snap.snapshotType).toBe("dom_text_and_image");
  });

  it("domText contains the ad headline and CTA", () => {
    const snap = extractDomSubtree(makeCandidate(), sponsoredCard);
    expect(snap.domText).toContain("Cut Your Cloud Bill");
    expect(snap.domText).toContain("Get a Free Quote");
  });

  it("linkUrls includes the CTA destination", () => {
    const snap = extractDomSubtree(makeCandidate(), sponsoredCard);
    expect(snap.linkUrls).toEqual(
      expect.arrayContaining(["https://cloudpro.example.com/landing?ref=tribune"])
    );
  });

  it("imageRefs includes the ad banner", () => {
    const snap = extractDomSubtree(makeCandidate(), sponsoredCard);
    expect(snap.imageRefs).toEqual(
      expect.arrayContaining(["/ads/cloudpro-banner.jpg"])
    );
  });
});
