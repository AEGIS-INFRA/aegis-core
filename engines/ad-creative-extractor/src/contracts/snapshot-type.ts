export const SNAPSHOT_TYPES = [
  "dom_text_and_image",
  "image_only",
  "iframe_region",
  "canvas_region",
  "video_container",
  "metadata_only",
] as const;

export type SnapshotType = (typeof SNAPSHOT_TYPES)[number];
