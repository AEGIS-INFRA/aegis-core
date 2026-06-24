import type { AdCandidate, CreativeSnapshot } from "../../contracts";
import { newEphemeralId, nowEpochMs } from "../../util";

// D1 notes: recorded on every cross-origin iframe snapshot to make inaccessibility explicit.
const D1_NOTES = [
  "cross_origin_iframe",
  "dom_not_accessible",
  "capture_unavailable_cross_origin",
] as const;

/**
 * Finds a human-readable label for the iframe from attributes on the element
 * itself or its immediate parent (the ad container usually carries aria-label).
 */
function findNearbyLabel(el: Element): string | undefined {
  const own = el.getAttribute("aria-label");
  if (own) return own;
  const parentLabel = el.parentElement?.getAttribute("aria-label");
  if (parentLabel) return parentLabel;
  return undefined;
}

export function extractCrossOriginIframe(
  candidate: AdCandidate,
  element: Element
): CreativeSnapshot {
  // frameOriginHint is stamped at detection time from the live src attribute.
  // We prefer it over the element's current src, which may have been replaced
  // with about:blank in test environments.
  const iframeSrc =
    candidate.source.frameOriginHint ?? element.getAttribute("src") ?? undefined;

  const nearbyLabel = findNearbyLabel(element);

  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "iframe_region",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    ...(iframeSrc !== undefined && { linkUrls: [iframeSrc] }),
    ...(nearbyLabel !== undefined && { accessibleText: nearbyLabel }),
    extractionNotes: [...D1_NOTES],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}
