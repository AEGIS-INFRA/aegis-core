import { describe, it, expect } from "vitest";
import { extractMetadataAndBounds } from "./MetadataAndBoundsExtractor";
import type { AdCandidate } from "../../contracts";

function makeCandidate(): AdCandidate {
  return {
    candidateId: "cand-meta",
    adLikelihood: 0.5,
    accessMode: "metadata_and_bounds_only",
    bounds: { x: 10, y: 20, width: 160, height: 600 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "div", discoveredAtEpochMs: 0 },
  };
}

describe("extractMetadataAndBounds", () => {
  it("returns snapshotType metadata_only", () => {
    expect(extractMetadataAndBounds(makeCandidate()).snapshotType).toBe("metadata_only");
  });

  it("preserves candidateId and bounds", () => {
    const snap = extractMetadataAndBounds(makeCandidate());
    expect(snap.candidateId).toBe("cand-meta");
    expect(snap.bounds).toEqual({ x: 10, y: 20, width: 160, height: 600 });
  });

  it("records dom_not_accessible note", () => {
    expect(extractMetadataAndBounds(makeCandidate()).extractionNotes).toContain("dom_not_accessible");
  });

  it("privacy flags are safe", () => {
    const snap = extractMetadataAndBounds(makeCandidate());
    expect(snap.privacy.containsRawDom).toBe(false);
    expect(snap.privacy.containsScreenshot).toBe(false);
  });
});
