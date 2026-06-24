import { describe, it, expect } from "vitest";
import { extractCanvasRegion } from "./CanvasRegionExtractor";
import type { AdCandidate } from "../../contracts";

function makeCandidate(): AdCandidate {
  return {
    candidateId: "cand-canvas",
    adLikelihood: 0.6,
    accessMode: "canvas_region_only",
    bounds: { x: 0, y: 0, width: 728, height: 90 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "canvas", discoveredAtEpochMs: 0 },
  };
}

describe("extractCanvasRegion", () => {
  it("returns snapshotType canvas_region", () => {
    expect(extractCanvasRegion(makeCandidate()).snapshotType).toBe("canvas_region");
  });

  it("preserves candidateId and bounds", () => {
    const snap = extractCanvasRegion(makeCandidate());
    expect(snap.candidateId).toBe("cand-canvas");
    expect(snap.bounds).toEqual({ x: 0, y: 0, width: 728, height: 90 });
  });

  it("records canvas_pixel_data_inaccessible note", () => {
    expect(extractCanvasRegion(makeCandidate()).extractionNotes).toContain(
      "canvas_pixel_data_inaccessible"
    );
  });

  it("privacy flags are safe", () => {
    const snap = extractCanvasRegion(makeCandidate());
    expect(snap.privacy.containsRawDom).toBe(false);
    expect(snap.privacy.containsScreenshot).toBe(false);
  });
});
