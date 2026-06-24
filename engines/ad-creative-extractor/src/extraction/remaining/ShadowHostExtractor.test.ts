import { describe, it, expect } from "vitest";
import { extractShadowHost } from "./ShadowHostExtractor";
import type { AdCandidate } from "../../contracts";

function makeCandidate(): AdCandidate {
  return {
    candidateId: "cand-shadow",
    adLikelihood: 0.7,
    accessMode: "shadow_host_only",
    bounds: { x: 0, y: 0, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "div", nodeRole: "shadow-host", discoveredAtEpochMs: 0 },
  };
}

describe("extractShadowHost", () => {
  it("returns snapshotType metadata_only", () => {
    expect(extractShadowHost(makeCandidate()).snapshotType).toBe("metadata_only");
  });

  it("preserves candidateId and bounds", () => {
    const snap = extractShadowHost(makeCandidate());
    expect(snap.candidateId).toBe("cand-shadow");
    expect(snap.bounds).toEqual({ x: 0, y: 0, width: 300, height: 250 });
  });

  it("records shadow_dom_boundary and dom_not_accessible notes", () => {
    const snap = extractShadowHost(makeCandidate());
    expect(snap.extractionNotes).toContain("shadow_dom_boundary");
    expect(snap.extractionNotes).toContain("dom_not_accessible");
  });

  it("privacy flags are safe", () => {
    const snap = extractShadowHost(makeCandidate());
    expect(snap.privacy.containsRawDom).toBe(false);
    expect(snap.privacy.containsScreenshot).toBe(false);
  });
});
