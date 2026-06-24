import { describe, it, expect } from "vitest";
import { EXTRACTION_NOTES, EXTRACTION_NOTE_SET } from "./ExtractionNotes";
import { extractDomSubtree } from "./dom-subtree/DomSubtreeExtractor";
import { extractCrossOriginIframe } from "./cross-origin-iframe/CrossOriginIframeExtractor";
import { extractMetadataAndBounds } from "./remaining/MetadataAndBoundsExtractor";
import { extractShadowHost } from "./remaining/ShadowHostExtractor";
import { extractCanvasRegion } from "./remaining/CanvasRegionExtractor";
import { extractVideoContainer } from "./remaining/VideoContainerExtractor";
import { extractStub } from "./stub-extractor";
import type { AdCandidate, CreativeSnapshot } from "../contracts";

function baseCandidate(accessMode: AdCandidate["accessMode"]): AdCandidate {
  return {
    candidateId: "audit-cand",
    adLikelihood: 0.8,
    accessMode,
    bounds: { x: 0, y: 0, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "div", discoveredAtEpochMs: 0 },
  };
}

function allSnapshots(): CreativeSnapshot[] {
  const div = document.createElement("div");
  div.textContent = "Ad copy";

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-label", "Advertisement");

  const video = document.createElement("video");
  video.setAttribute("src", "https://cdn.example.com/ad.mp4");

  return [
    extractDomSubtree(baseCandidate("dom_subtree_accessible"), div),
    extractCrossOriginIframe(baseCandidate("cross_origin_iframe_metadata_only"), iframe),
    extractMetadataAndBounds(baseCandidate("metadata_and_bounds_only")),
    extractShadowHost(baseCandidate("shadow_host_only")),
    extractCanvasRegion(baseCandidate("canvas_region_only")),
    extractVideoContainer(baseCandidate("video_container_only"), video),
    extractStub(baseCandidate("dom_subtree_accessible")),
  ];
}

describe("extractionNotes audit", () => {
  it("every note emitted by every extractor is in the vocabulary", () => {
    const unknown: string[] = [];
    for (const snap of allSnapshots()) {
      for (const note of snap.extractionNotes) {
        if (!EXTRACTION_NOTE_SET.has(note)) {
          unknown.push(`${snap.snapshotType}: "${note}"`);
        }
      }
    }
    expect(unknown).toEqual([]);
  });

  it("extractors that record a limitation emit at least one note", () => {
    // dom_text_and_image has no limitation to report — empty notes there is correct.
    const limitationModes = allSnapshots().filter(
      (s) => s.snapshotType !== "dom_text_and_image"
    );
    const empty: string[] = [];
    for (const snap of limitationModes) {
      if (snap.extractionNotes.length === 0) {
        empty.push(snap.snapshotType);
      }
    }
    expect(empty).toEqual([]);
  });

  it("EXTRACTION_NOTE_SET contains every note in EXTRACTION_NOTES", () => {
    // Smoke-check the set mirrors the array — catches copy-paste drift.
    for (const note of EXTRACTION_NOTES) {
      expect(EXTRACTION_NOTE_SET.has(note)).toBe(true);
    }
  });
});
