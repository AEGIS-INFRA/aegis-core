/**
 * Frame-aware extraction (H3, extraction half).
 *
 * The detector was taught to read frame content first; this covers the other
 * half — that the SNAPSHOT reflects what was detected, rather than an empty
 * payload the consumer cannot distinguish from a genuinely empty element.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { extractDomSubtree } from "./DomSubtreeExtractor";
import { frameRoot } from "../../features/frame-content";
import type { AdCandidate } from "../../contracts";

const candidate = {
  candidateId: "t",
  adLikelihood: 1,
  accessMode: "dom_subtree_accessible",
  bounds: { x: 0, y: 0, width: 300, height: 250 },
  signals: [],
  source: { frameUrl: "about:blank", tagName: "iframe" },
} as unknown as AdCandidate;

beforeAll(() => {
  const w = window as unknown as {
    happyDOM?: { settings: { disableIframePageLoading?: boolean } };
  };
  if (w.happyDOM?.settings) w.happyDOM.settings.disableIframePageLoading = true;
});

describe("frame-aware extraction", () => {
  it("reads text, links and images out of a srcdoc frame", () => {
    document.body.innerHTML =
      '<iframe id="f" srcdoc="&lt;p&gt;Advertisement&lt;/p&gt;&lt;a href=&quot;/offer&quot;&gt;Shop now&lt;/a&gt;&lt;img src=&quot;/creative.png&quot;&gt;"></iframe>';
    const snap = extractDomSubtree(candidate, document.getElementById("f")!);

    expect(snap.domText).toContain("Advertisement");
    expect(snap.linkUrls).toEqual(["/offer"]);
    expect(snap.imageRefs).toEqual(["/creative.png"]);
    expect(snap.extractionNotes).toContain("frame_content_read");
  });

  it("marks provenance so frame content is distinguishable from host content", () => {
    document.body.innerHTML = '<div id="d"><p>Sponsored</p></div>';
    const snap = extractDomSubtree(candidate, document.getElementById("d")!);
    // A plain element must NOT claim frame provenance.
    expect(snap.extractionNotes).not.toContain("frame_content_read");
  });

  it("returns nothing for a cross-origin frame — D1, never fake the content", () => {
    document.body.innerHTML =
      '<iframe id="x" src="https://ads.example-network.test/slot"></iframe>';
    const el = document.getElementById("x")!;
    // frameRoot must refuse it rather than throwing or inventing content.
    expect(frameRoot(el)).toBeNull();
    const snap = extractDomSubtree(candidate, el);
    expect(snap.extractionNotes).not.toContain("frame_content_read");
  });

  it("keeps host content when a frame has nothing readable", () => {
    document.body.innerHTML = '<iframe id="e" srcdoc=""></iframe>';
    const snap = extractDomSubtree(candidate, document.getElementById("e")!);
    expect(snap.extractionNotes).toEqual([]);
  });
});
