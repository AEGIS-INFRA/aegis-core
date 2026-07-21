/**
 * Canonical vocabulary for extractionNotes across all snapshot modes.
 *
 * Every string written into CreativeSnapshot.extractionNotes must appear here.
 * The audit test in ExtractionNotes.test.ts enforces this at test time.
 */
export const EXTRACTION_NOTES = [
  // Successes
  "capture_success",

  // Capability limits — DOM
  "dom_not_accessible",
  "shadow_dom_boundary",

  // Capability limits — visual capture
  "capture_disabled",
  "capture_unavailable_cross_origin",
  "capture_no_provider",
  "capture_failed",

  // Mode-specific limits
  "canvas_pixel_data_inaccessible",
  "video_stream_inaccessible",

  // Provenance / identity
  "cross_origin_iframe",
  // Content was read from a frame's own document rather than the host subtree
  // (srcdoc, or a loaded same-origin frame). Marks the snapshot's provenance so
  // a consumer can tell frame content apart from host content.
  "frame_content_read",

  // Legacy (stub extractor, removed when 10.1 ships)
  "stub_extraction",
] as const;

export type ExtractionNote = (typeof EXTRACTION_NOTES)[number];

export const EXTRACTION_NOTE_SET: ReadonlySet<string> = new Set(EXTRACTION_NOTES);
