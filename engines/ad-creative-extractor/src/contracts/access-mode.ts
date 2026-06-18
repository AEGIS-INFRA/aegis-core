export const ACCESS_MODES = [
  "dom_subtree_accessible",
  "cross_origin_iframe_metadata_only",
  "shadow_host_only",
  "canvas_region_only",
  "video_container_only",
  "metadata_and_bounds_only",
] as const;

export type AccessMode = (typeof ACCESS_MODES)[number];
