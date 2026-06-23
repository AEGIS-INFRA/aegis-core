import type { Bounds } from "../contracts";

export interface GeometryFeatures {
  bounds: Bounds;
  standardAdSize: boolean;
  sticky: boolean;
  editorialMarker: boolean;
  navOrHeader: boolean;
}

// IAB standard display ad sizes [width, height]
const STANDARD_AD_SIZES: readonly [number, number][] = [
  [300, 250],  // Medium Rectangle
  [728, 90],   // Leaderboard
  [160, 600],  // Wide Skyscraper
  [300, 600],  // Half Page
  [970, 90],   // Billboard
  [970, 250],  // Billboard tall
  [320, 50],   // Mobile Banner
  [320, 100],  // Mobile Large Banner
  [300, 50],   // Mobile Banner small
  [468, 60],   // Full Banner
  [234, 60],   // Half Banner
  [120, 600],  // Skyscraper
  [336, 280],  // Large Rectangle
  [250, 250],  // Square
];

export function getBounds(node: Element): Bounds {
  const r = node.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

export function isStandardAdSize(bounds: Bounds): boolean {
  return STANDARD_AD_SIZES.some(
    ([w, h]) => bounds.width === w && bounds.height === h
  );
}
