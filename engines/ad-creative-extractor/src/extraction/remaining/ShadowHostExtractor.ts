import type { AdCandidate, CreativeSnapshot } from "../../contracts";
import { newEphemeralId, nowEpochMs } from "../../util";

export function extractShadowHost(candidate: AdCandidate): CreativeSnapshot {
  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "metadata_only",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    extractionNotes: ["shadow_dom_boundary", "dom_not_accessible"],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}
