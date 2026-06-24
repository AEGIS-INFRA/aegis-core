import { describe, it, expect } from "vitest";
import { extractVideoContainer } from "./VideoContainerExtractor";
import type { AdCandidate } from "../../contracts";

function makeCandidate(): AdCandidate {
  return {
    candidateId: "cand-video",
    adLikelihood: 0.65,
    accessMode: "video_container_only",
    bounds: { x: 0, y: 0, width: 640, height: 360 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "video", discoveredAtEpochMs: 0 },
  };
}

describe("extractVideoContainer", () => {
  it("returns snapshotType video_container", () => {
    const el = document.createElement("video");
    expect(extractVideoContainer(makeCandidate(), el).snapshotType).toBe("video_container");
  });

  it("preserves candidateId and bounds", () => {
    const el = document.createElement("video");
    const snap = extractVideoContainer(makeCandidate(), el);
    expect(snap.candidateId).toBe("cand-video");
    expect(snap.bounds).toEqual({ x: 0, y: 0, width: 640, height: 360 });
  });

  it("captures video src as linkUrls when present", () => {
    const el = document.createElement("video");
    el.setAttribute("src", "https://cdn.example.com/ad.mp4");
    const snap = extractVideoContainer(makeCandidate(), el);
    expect(snap.linkUrls).toEqual(["https://cdn.example.com/ad.mp4"]);
  });

  it("captures poster attribute as imageRefs when present", () => {
    const el = document.createElement("video");
    el.setAttribute("poster", "/ads/poster.jpg");
    const snap = extractVideoContainer(makeCandidate(), el);
    expect(snap.imageRefs).toEqual(["/ads/poster.jpg"]);
  });

  it("omits linkUrls when video has no src", () => {
    const el = document.createElement("video");
    expect(extractVideoContainer(makeCandidate(), el).linkUrls).toBeUndefined();
  });

  it("omits imageRefs when video has no poster", () => {
    const el = document.createElement("video");
    expect(extractVideoContainer(makeCandidate(), el).imageRefs).toBeUndefined();
  });

  it("records video_stream_inaccessible note", () => {
    const el = document.createElement("video");
    expect(extractVideoContainer(makeCandidate(), el).extractionNotes).toContain(
      "video_stream_inaccessible"
    );
  });

  it("privacy flags are safe", () => {
    const el = document.createElement("video");
    const snap = extractVideoContainer(makeCandidate(), el);
    expect(snap.privacy.containsRawDom).toBe(false);
    expect(snap.privacy.containsScreenshot).toBe(false);
  });
});
