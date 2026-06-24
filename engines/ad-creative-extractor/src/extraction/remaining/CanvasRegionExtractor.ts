import type { AdCandidate, CreativeSnapshot } from "../../contracts";
import { newEphemeralId, nowEpochMs } from "../../util";

export function extractCanvasRegion(candidate: AdCandidate): CreativeSnapshot {
  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "canvas_region",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    extractionNotes: ["canvas_pixel_data_inaccessible"],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}
