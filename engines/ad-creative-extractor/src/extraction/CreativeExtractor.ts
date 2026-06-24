import type { AdCandidate, CreativeSnapshot } from "../contracts";
import { newEphemeralId, nowEpochMs } from "../util";
import { extractDomSubtree } from "./dom-subtree/DomSubtreeExtractor";
import { extractCrossOriginIframe } from "./cross-origin-iframe/CrossOriginIframeExtractor";
import { extractMetadataAndBounds } from "./remaining/MetadataAndBoundsExtractor";
import { extractShadowHost } from "./remaining/ShadowHostExtractor";
import { extractCanvasRegion } from "./remaining/CanvasRegionExtractor";
import { extractVideoContainer } from "./remaining/VideoContainerExtractor";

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

export function extract(candidate: AdCandidate, element?: Element): CreativeSnapshot {
  switch (candidate.accessMode) {
    case "dom_subtree_accessible":
      return element !== undefined
        ? extractDomSubtree(candidate, element)
        : metadataOnly(candidate);
    case "cross_origin_iframe_metadata_only":
      return element !== undefined
        ? extractCrossOriginIframe(candidate, element)
        : metadataOnly(candidate);
    case "shadow_host_only":
      return extractShadowHost(candidate);
    case "canvas_region_only":
      return extractCanvasRegion(candidate);
    case "video_container_only":
      return element !== undefined
        ? extractVideoContainer(candidate, element)
        : metadataOnly(candidate);
    case "metadata_and_bounds_only":
      return extractMetadataAndBounds(candidate);
  }
}
