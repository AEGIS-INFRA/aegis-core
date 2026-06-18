import { describe, it, expect } from "vitest";
import { extractStub } from "./stub-extractor";
import type { AdCandidate } from "../contracts";

const candidate: AdCandidate = {
  candidateId: "eph_test-candidate",
  adLikelihood: 0.91,
  accessMode: "dom_subtree_accessible",
  bounds: { x: 0, y: 100, width: 300, height: 250 },
  coordinateSpace: "viewport",
  signals: [],
  source: { discoveredAtEpochMs: Date.now() },
};

describe("extractStub", () => {
  it("produces a metadata_only snapshot", () => {
    expect(extractStub(candidate).snapshotType).toBe("metadata_only");
  });

  it("carries the candidateId through to the snapshot", () => {
    expect(extractStub(candidate).candidateId).toBe(candidate.candidateId);
  });

  it("assigns a unique snapshotId on every call", () => {
    const a = extractStub(candidate);
    const b = extractStub(candidate);
    expect(a.snapshotId).not.toBe(b.snapshotId);
  });

  it("copies bounds from the candidate", () => {
    expect(extractStub(candidate).bounds).toEqual(candidate.bounds);
  });

  it("sets the stub extraction note", () => {
    expect(extractStub(candidate).extractionNotes).toContain("stub_extraction");
  });

  it("enforces privacy defaults — no raw DOM or screenshot", () => {
    const { privacy } = extractStub(candidate);
    expect(privacy.containsRawDom).toBe(false);
    expect(privacy.containsScreenshot).toBe(false);
  });
});
