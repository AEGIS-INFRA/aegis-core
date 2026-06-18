import type { AdCandidate, CreativeSnapshot } from "../contracts";
import { newEphemeralId, nowEpochMs } from "../util";

export function extractStub(candidate: AdCandidate): CreativeSnapshot {
  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "metadata_only",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    extractionNotes: ["stub_extraction"],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}
