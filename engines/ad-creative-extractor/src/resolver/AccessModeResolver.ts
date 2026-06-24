import type { AdCandidate, AccessMode } from "../contracts";

/**
 * Maps an AdCandidate to the correct AccessMode before extraction begins.
 *
 * Priority order:
 *   1. iframe + cross-origin signal  → cross_origin_iframe_metadata_only
 *   2. iframe (same-origin)          → dom_subtree_accessible
 *   3. canvas                        → canvas_region_only
 *   4. video                         → video_container_only
 *   5. shadow-host role              → shadow_host_only
 *   6. unknown / no tag              → metadata_and_bounds_only
 *   7. everything else               → dom_subtree_accessible
 */
export function resolveAccessMode(candidate: AdCandidate): AccessMode {
  const tag = candidate.source.tagName ?? "";

  if (!tag) return "metadata_and_bounds_only";

  if (tag === "iframe") {
    const crossOrigin = candidate.signals.some(
      (s) => s.name === "cross_origin_iframe" && s.value > 0
    );
    return crossOrigin
      ? "cross_origin_iframe_metadata_only"
      : "dom_subtree_accessible";
  }

  if (tag === "canvas") return "canvas_region_only";
  if (tag === "video") return "video_container_only";

  if (candidate.source.nodeRole === "shadow-host") return "shadow_host_only";

  return "dom_subtree_accessible";
}
