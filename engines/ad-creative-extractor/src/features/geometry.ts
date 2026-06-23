import type { Bounds } from "../contracts";

export interface GeometryFeatures {
  bounds: Bounds;
  standardAdSize: boolean;
  sticky: boolean;
  editorialMarker: boolean;
  navOrHeader: boolean;
}
