import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractCrossOriginIframe } from "./CrossOriginIframeExtractor";
import type { AdCandidate } from "../../contracts";

const fixturesDir = join(__dirname, "../../../test/fixtures");

const SIDEBAR_SRC =
  "https://ads.doubleclick.example.com/slot?sz=300x250&pos=sidebar&ord=12345";

function makeCandidate(overrides: Partial<AdCandidate> = {}): AdCandidate {
  return {
    candidateId: "cand-iframe",
    adLikelihood: 0.94,
    accessMode: "cross_origin_iframe_metadata_only",
    bounds: { x: 0, y: 0, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "iframe", discoveredAtEpochMs: 0 },
    ...overrides,
  };
}

describe("extractCrossOriginIframe", () => {
  it("returns snapshotType iframe_region", () => {
    const el = document.createElement("iframe");
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.snapshotType).toBe("iframe_region");
  });

  it("records all three D1 inaccessibility notes", () => {
    const el = document.createElement("iframe");
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.extractionNotes).toContain("cross_origin_iframe");
    expect(snap.extractionNotes).toContain("dom_not_accessible");
    expect(snap.extractionNotes).toContain("capture_unavailable_cross_origin");
  });

  it("uses frameOriginHint from candidate as the iframe src", () => {
    const el = document.createElement("iframe");
    el.setAttribute("src", "about:blank");
    const candidate = makeCandidate({
      source: { tagName: "iframe", frameOriginHint: SIDEBAR_SRC, discoveredAtEpochMs: 0 },
    });
    const snap = extractCrossOriginIframe(candidate, el);
    expect(snap.linkUrls).toEqual([SIDEBAR_SRC]);
  });

  it("falls back to element src when frameOriginHint is absent", () => {
    const el = document.createElement("iframe");
    el.setAttribute("src", "https://ads.example.com/fallback");
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.linkUrls).toEqual(["https://ads.example.com/fallback"]);
  });

  it("captures aria-label from the iframe element as accessibleText", () => {
    const el = document.createElement("iframe");
    el.setAttribute("aria-label", "Advertisement");
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.accessibleText).toBe("Advertisement");
  });

  it("falls back to parent aria-label when iframe has none", () => {
    const parent = document.createElement("div");
    parent.setAttribute("aria-label", "Ad container");
    const el = document.createElement("iframe");
    parent.appendChild(el);
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.accessibleText).toBe("Ad container");
  });

  it("omits accessibleText when no label is found", () => {
    const el = document.createElement("iframe");
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.accessibleText).toBeUndefined();
  });

  it("omits linkUrls when no src is available", () => {
    const el = document.createElement("iframe");
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.linkUrls).toBeUndefined();
  });

  it("preserves candidateId and bounds", () => {
    const el = document.createElement("iframe");
    const candidate = makeCandidate({
      candidateId: "cand-42",
      bounds: { x: 5, y: 10, width: 300, height: 250 },
    });
    const snap = extractCrossOriginIframe(candidate, el);
    expect(snap.candidateId).toBe("cand-42");
    expect(snap.bounds).toEqual({ x: 5, y: 10, width: 300, height: 250 });
  });

  it("privacy defaults are safe — no raw DOM or screenshot", () => {
    const el = document.createElement("iframe");
    const snap = extractCrossOriginIframe(makeCandidate(), el);
    expect(snap.privacy.containsRawDom).toBe(false);
    expect(snap.privacy.containsScreenshot).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Fixture: sidebar iframe — golden assertions
// ---------------------------------------------------------------------------
describe("extractCrossOriginIframe — sidebar-iframe fixture", () => {
  let iframeEl: Element;

  beforeEach(() => {
    const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
    const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
    document.body.innerHTML = body.replace(
      /(<iframe[^>]*)\bsrc="[^"]*"/gi,
      '$1src="about:blank"'
    );
    iframeEl = document.querySelector("#sidebar-iframe")!;
  });

  it("fixture iframe element is present", () => {
    expect(iframeEl).not.toBeNull();
  });

  it("snapshotType is iframe_region", () => {
    const candidate = makeCandidate({
      source: { tagName: "iframe", frameOriginHint: SIDEBAR_SRC, discoveredAtEpochMs: 0 },
    });
    const snap = extractCrossOriginIframe(candidate, iframeEl);
    expect(snap.snapshotType).toBe("iframe_region");
  });

  it("linkUrls contains the original cross-origin src", () => {
    const candidate = makeCandidate({
      source: { tagName: "iframe", frameOriginHint: SIDEBAR_SRC, discoveredAtEpochMs: 0 },
    });
    const snap = extractCrossOriginIframe(candidate, iframeEl);
    expect(snap.linkUrls).toEqual([SIDEBAR_SRC]);
  });

  it("accessibleText is the iframe aria-label", () => {
    const candidate = makeCandidate({
      source: { tagName: "iframe", frameOriginHint: SIDEBAR_SRC, discoveredAtEpochMs: 0 },
    });
    const snap = extractCrossOriginIframe(candidate, iframeEl);
    expect(snap.accessibleText).toBe("Advertisement");
  });

  it("all three D1 notes are present", () => {
    const candidate = makeCandidate({
      source: { tagName: "iframe", frameOriginHint: SIDEBAR_SRC, discoveredAtEpochMs: 0 },
    });
    const snap = extractCrossOriginIframe(candidate, iframeEl);
    expect(snap.extractionNotes).toContain("cross_origin_iframe");
    expect(snap.extractionNotes).toContain("dom_not_accessible");
    expect(snap.extractionNotes).toContain("capture_unavailable_cross_origin");
  });
});
