import { describe, it, expect } from "vitest";
import { extract } from "./CreativeExtractor";
import type { AdCandidate, AccessMode } from "../contracts";

function candidate(accessMode: AccessMode): AdCandidate {
  return {
    candidateId: "priv-audit",
    adLikelihood: 0.9,
    accessMode,
    bounds: { x: 0, y: 0, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "div", discoveredAtEpochMs: 0 },
  };
}

const ALL_ACCESS_MODES: AccessMode[] = [
  "dom_subtree_accessible",
  "cross_origin_iframe_metadata_only",
  "shadow_host_only",
  "canvas_region_only",
  "video_container_only",
  "metadata_and_bounds_only",
];

function allSnapshots() {
  const div = document.createElement("div");
  div.textContent = "Sponsored";

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-label", "Ad");

  const video = document.createElement("video");
  video.setAttribute("src", "https://cdn.example.com/ad.mp4");

  const elementFor: Partial<Record<AccessMode, Element>> = {
    dom_subtree_accessible: div,
    cross_origin_iframe_metadata_only: iframe,
    video_container_only: video,
  };

  return ALL_ACCESS_MODES.map((mode) =>
    extract(candidate(mode), elementFor[mode])
  );
}

describe("privacy invariants — default config (captureScreenshot: false)", () => {
  it("no snapshot contains raw DOM content", () => {
    const leaks = allSnapshots()
      .filter((s) => s.privacy.containsRawDom)
      .map((s) => s.snapshotType);
    expect(leaks).toEqual([]);
  });

  it("no snapshot contains a screenshot", () => {
    const leaks = allSnapshots()
      .filter((s) => s.privacy.containsScreenshot)
      .map((s) => s.snapshotType);
    expect(leaks).toEqual([]);
  });

  it("no snapshot carries a visualCapture under default config", () => {
    const leaks = allSnapshots()
      .filter((s) => s.visualCapture !== undefined)
      .map((s) => s.snapshotType);
    expect(leaks).toEqual([]);
  });

  it("all snapshots are marked localOnly", () => {
    const nonLocal = allSnapshots()
      .filter((s) => !s.privacy.localOnly)
      .map((s) => s.snapshotType);
    expect(nonLocal).toEqual([]);
  });
});
