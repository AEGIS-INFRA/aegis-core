import type { AdCandidate, CreativeSnapshot } from "../contracts";
import { newEphemeralId, nowEpochMs } from "../util";

function metadataOnly(candidate: AdCandidate): CreativeSnapshot {
  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "metadata_only",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    extractionNotes: [],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}

export function extract(candidate: AdCandidate): CreativeSnapshot {
  switch (candidate.accessMode) {
    case "dom_subtree_accessible":
      return metadataOnly(candidate);
    case "cross_origin_iframe_metadata_only":
      return metadataOnly(candidate);
    case "shadow_host_only":
      return metadataOnly(candidate);
    case "canvas_region_only":
      return metadataOnly(candidate);
    case "video_container_only":
      return metadataOnly(candidate);
    case "metadata_and_bounds_only":
      return metadataOnly(candidate);
  }
}
