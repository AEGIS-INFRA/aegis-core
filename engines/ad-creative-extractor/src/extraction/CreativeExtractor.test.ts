import { describe, it, expect } from "vitest";
import { extract } from "./CreativeExtractor";
import type { AdCandidate, AccessMode } from "../contracts";
import { ACCESS_MODES } from "../contracts";

function makeCandidate(accessMode: AccessMode): AdCandidate {
  return {
    candidateId: "cand-1",
    adLikelihood: 0.8,
    accessMode,
    bounds: { x: 10, y: 20, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "div", discoveredAtEpochMs: 0 },
  };
}

describe("extract — dispatcher", () => {
  it("returns a snapshot with the same candidateId", () => {
    const snapshot = extract(makeCandidate("dom_subtree_accessible"));
    expect(snapshot.candidateId).toBe("cand-1");
  });

  it("returns a snapshot with a non-empty snapshotId", () => {
    const snapshot = extract(makeCandidate("dom_subtree_accessible"));
    expect(snapshot.snapshotId).toBeTruthy();
  });

  it("preserves bounds from the candidate", () => {
    const snapshot = extract(makeCandidate("dom_subtree_accessible"));
    expect(snapshot.bounds).toEqual({ x: 10, y: 20, width: 300, height: 250 });
  });

  it("every access mode produces a valid snapshot", () => {
    for (const mode of ACCESS_MODES) {
      const snapshot = extract(makeCandidate(mode));
      expect(snapshot.candidateId).toBe("cand-1");
      expect(snapshot.snapshotId).toBeTruthy();
      expect(snapshot.snapshotType).toBeTruthy();
      expect(Array.isArray(snapshot.extractionNotes)).toBe(true);
      expect(snapshot.privacy).toBeDefined();
    }
  });

  it("two calls produce different snapshotIds", () => {
    const a = extract(makeCandidate("dom_subtree_accessible"));
    const b = extract(makeCandidate("dom_subtree_accessible"));
    expect(a.snapshotId).not.toBe(b.snapshotId);
  });

  it("privacy defaults are safe — no raw DOM or screenshot", () => {
    for (const mode of ACCESS_MODES) {
      const snapshot = extract(makeCandidate(mode));
      expect(snapshot.privacy.containsRawDom).toBe(false);
      expect(snapshot.privacy.containsScreenshot).toBe(false);
    }
  });
});
