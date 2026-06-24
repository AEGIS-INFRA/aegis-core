import type { AdCandidate, CreativeSnapshot } from "../../contracts";
import { newEphemeralId, nowEpochMs } from "../../util";
import { extractDomText } from "./extractDomText";
import { extractLinkUrls } from "./extractLinkUrls";
import { extractImageRefs } from "./extractImageRefs";

export function extractDomSubtree(
  candidate: AdCandidate,
  el: Element
): CreativeSnapshot {
  const domText = extractDomText(el);
  const linkUrls = extractLinkUrls(el);
  const imageRefs = extractImageRefs(el);

  return {
    candidateId: candidate.candidateId,
    snapshotId: newEphemeralId(),
    snapshotType: "dom_text_and_image",
    captureEpochMs: nowEpochMs(),
    bounds: candidate.bounds,
    ...(domText !== undefined && { domText }),
    ...(linkUrls !== undefined && { linkUrls }),
    ...(imageRefs !== undefined && { imageRefs }),
    extractionNotes: [],
    privacy: {
      localOnly: true,
      containsRawDom: false,
      containsScreenshot: false,
    },
  };
}
