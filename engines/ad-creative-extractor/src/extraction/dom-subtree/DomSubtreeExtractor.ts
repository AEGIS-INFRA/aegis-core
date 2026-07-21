import type { AdCandidate, CreativeSnapshot } from "../../contracts";
import { newEphemeralId, nowEpochMs } from "../../util";
import { frameRoot } from "../../features/frame-content";
import { extractDomText } from "./extractDomText";
import { extractLinkUrls } from "./extractLinkUrls";
import { extractImageRefs } from "./extractImageRefs";

/**
 * Merge two optional string lists, preserving order and dropping duplicates.
 * Returns undefined when both are absent, matching the sub-extractors' contract.
 */
function merge(
  a: string[] | undefined,
  b: string[] | undefined
): string[] | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return [...new Set([...a, ...b])];
}

function snapshot(
  candidate: AdCandidate,
  domText: string | undefined,
  linkUrls: string[] | undefined,
  imageRefs: string[] | undefined,
  extractionNotes: string[]
): CreativeSnapshot {
  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "dom_text_and_image",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    ...(domText !== undefined && { domText }),
    ...(linkUrls !== undefined && { linkUrls }),
    ...(imageRefs !== undefined && { imageRefs }),
    extractionNotes,
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}

export function extractDomSubtree(
  candidate: AdCandidate,
  el: Element
): CreativeSnapshot {
  const hostText = extractDomText(el);
  const hostLinks = extractLinkUrls(el);
  const hostImages = extractImageRefs(el);

  // A frame's creative lives in the frame's own document, not in the host
  // subtree. Reading only the host returned an empty snapshot for every srcdoc
  // and same-origin frame ad — and returned it silently, so a consumer could
  // not tell "there was nothing here" from "there was a creative here I could
  // not reach". H3 made the frame visible to detection; this makes the
  // extracted snapshot agree with it.
  //
  // Cross-origin frames never reach this path: the detector routes them to
  // cross_origin_iframe_metadata_only, and frameRoot() returns null for them in
  // any case. Their content stays unavailable by design (D1).
  const root = frameRoot(el);
  if (root === null) {
    return snapshot(candidate, hostText, hostLinks, hostImages, []);
  }

  const frameText = extractDomText(root);
  const frameLinks = extractLinkUrls(root);
  const frameImages = extractImageRefs(root);

  // The note means "frame content is in this snapshot", not "the element was a
  // frame". An empty frame contributes nothing, so claiming frame provenance for
  // it would tell a consumer the payload came from somewhere it did not.
  const contributed =
    frameText !== undefined || frameLinks !== undefined || frameImages !== undefined;
  if (!contributed) {
    return snapshot(candidate, hostText, hostLinks, hostImages, []);
  }

  const domText =
    hostText !== undefined && frameText !== undefined
      ? `${hostText} ${frameText}`
      : (frameText ?? hostText);

  return snapshot(
    candidate,
    domText,
    merge(hostLinks, frameLinks),
    merge(hostImages, frameImages),
    ["frame_content_read"]
  );
}
