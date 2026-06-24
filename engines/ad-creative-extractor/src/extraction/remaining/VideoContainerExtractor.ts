import type { AdCandidate, CreativeSnapshot } from "../../contracts";
import { newEphemeralId, nowEpochMs } from "../../util";

export function extractVideoContainer(
  candidate: AdCandidate,
  element: Element
): CreativeSnapshot {
  // Capture the video src attribute as the one accessible link.
  const videoSrc = element.getAttribute("src") ?? undefined;
  // poster image is a safe, static attribute we can record.
  const posterSrc = element.getAttribute("poster") ?? undefined;

  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "video_container",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    ...(videoSrc !== undefined && { linkUrls: [videoSrc] }),
    ...(posterSrc !== undefined && { imageRefs: [posterSrc] }),
    extractionNotes: ["video_stream_inaccessible"],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}
