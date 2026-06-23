import { describe, it, expect } from "vitest";
import { resolveAccessMode } from "./AccessModeResolver";
import type { AdCandidate, CandidateSignal } from "../contracts";

function makeCandidate(
  tagName: string,
  signals: CandidateSignal[] = [],
  nodeRole?: string
): AdCandidate {
  return {
    candidateId: "test",
    adLikelihood: 0.8,
    accessMode: "dom_subtree_accessible",
    bounds: { x: 0, y: 0, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals,
    source: {
      tagName,
      discoveredAtEpochMs: 0,
      ...(nodeRole !== undefined && { nodeRole }),
    },
  };
}

function crossOriginSignal(): CandidateSignal {
  return {
    name: "cross_origin_iframe",
    value: 1,
    weight: 0.4,
    contribution: 0.4,
    explanation: "cross-origin iframe detected",
  };
}

describe("resolveAccessMode", () => {
  it("returns cross_origin_iframe_metadata_only for a cross-origin iframe", () => {
    const candidate = makeCandidate("iframe", [crossOriginSignal()]);
    expect(resolveAccessMode(candidate)).toBe("cross_origin_iframe_metadata_only");
  });

  it("returns dom_subtree_accessible for a same-origin iframe", () => {
    const candidate = makeCandidate("iframe");
    expect(resolveAccessMode(candidate)).toBe("dom_subtree_accessible");
  });

  it("returns canvas_region_only for a canvas element", () => {
    expect(resolveAccessMode(makeCandidate("canvas"))).toBe("canvas_region_only");
  });

  it("returns video_container_only for a video element", () => {
    expect(resolveAccessMode(makeCandidate("video"))).toBe("video_container_only");
  });

  it("returns shadow_host_only when nodeRole is shadow-host", () => {
    const candidate = makeCandidate("div", [], "shadow-host");
    expect(resolveAccessMode(candidate)).toBe("shadow_host_only");
  });

  it("returns metadata_and_bounds_only when tagName is missing", () => {
    const candidate = makeCandidate("", []);
    expect(resolveAccessMode(candidate)).toBe("metadata_and_bounds_only");
  });

  it("returns dom_subtree_accessible for a plain div", () => {
    expect(resolveAccessMode(makeCandidate("div"))).toBe("dom_subtree_accessible");
  });

  it("returns dom_subtree_accessible for a section element", () => {
    expect(resolveAccessMode(makeCandidate("section"))).toBe("dom_subtree_accessible");
  });

  it("ignores cross_origin_iframe signal on non-iframe elements", () => {
    // A div with a cross-origin signal should still be dom_subtree_accessible
    const candidate = makeCandidate("div", [crossOriginSignal()]);
    expect(resolveAccessMode(candidate)).toBe("dom_subtree_accessible");
  });

  // Fixture mapping checks
  it("fixture: sidebar iframe → cross_origin_iframe_metadata_only", () => {
    const candidate = makeCandidate("iframe", [crossOriginSignal()]);
    expect(resolveAccessMode(candidate)).toBe("cross_origin_iframe_metadata_only");
  });

  it("fixture: sponsored native card → dom_subtree_accessible", () => {
    const candidate = makeCandidate("div");
    expect(resolveAccessMode(candidate)).toBe("dom_subtree_accessible");
  });

  it("fixture: ambiguous (no tag) → metadata_and_bounds_only", () => {
    const candidate = makeCandidate("");
    expect(resolveAccessMode(candidate)).toBe("metadata_and_bounds_only");
  });
});
