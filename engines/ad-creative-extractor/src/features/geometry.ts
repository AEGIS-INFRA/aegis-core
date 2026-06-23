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

export function isSticky(node: Element): boolean {
  const style = (node as HTMLElement).style;
  if (style !== undefined) {
    const pos = style.position;
    if (pos === "fixed" || pos === "sticky") return true;
  }
  // Also check computed style for elements styled via CSS classes
  const computed =
    typeof getComputedStyle !== "undefined"
      ? getComputedStyle(node)
      : undefined;
  if (computed !== undefined) {
    const pos = computed.position;
    if (pos === "fixed" || pos === "sticky") return true;
  }
  return false;
}

export function getBounds(node: Element): Bounds {
  const r = node.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

export function isStandardAdSize(bounds: Bounds): boolean {
  return STANDARD_AD_SIZES.some(
    ([w, h]) => bounds.width === w && bounds.height === h
  );
}

const EDITORIAL_ATTRS = ["data-editorial", "data-article", "data-content"];
const EDITORIAL_CLASS_TOKENS = ["editorial", "article-body", "content-body", "byline", "author"];
const NAV_TAGS = new Set(["NAV", "HEADER", "FOOTER"]);
const NAV_ROLES = new Set(["navigation", "banner", "contentinfo"]);
const NAV_CLASS_TOKENS = ["nav-", "header-", "site-header", "main-nav", "top-nav"];

export function hasEditorialMarker(node: Element): boolean {
  for (const attr of EDITORIAL_ATTRS) {
    if (node.hasAttribute(attr)) return true;
  }
  const classes = node.className ?? "";
  const classStr = typeof classes === "string" ? classes.toLowerCase() : "";
  if (EDITORIAL_CLASS_TOKENS.some((t) => classStr.includes(t))) return true;
  // Walk ancestors up to 3 levels
  let ancestor = node.parentElement;
  for (let i = 0; i < 3 && ancestor !== null; i++) {
    for (const attr of EDITORIAL_ATTRS) {
      if (ancestor.hasAttribute(attr)) return true;
    }
    ancestor = ancestor.parentElement;
  }
  return false;
}

export function isNavOrHeader(node: Element): boolean {
  if (NAV_TAGS.has(node.tagName)) return true;
  const role = node.getAttribute("role") ?? "";
  if (NAV_ROLES.has(role)) return true;
  const classStr = (node.className ?? "").toString().toLowerCase();
  if (NAV_CLASS_TOKENS.some((t) => classStr.includes(t))) return true;
  // Walk ancestors up to 3 levels
  let ancestor = node.parentElement;
  for (let i = 0; i < 3 && ancestor !== null; i++) {
    if (NAV_TAGS.has(ancestor.tagName)) return true;
    const aRole = ancestor.getAttribute("role") ?? "";
    if (NAV_ROLES.has(aRole)) return true;
    ancestor = ancestor.parentElement;
  }
  return false;
}

export function extractGeometryFeatures(node: Element): GeometryFeatures {
  const bounds = getBounds(node);
  // When layout isn't available (e.g. test env without a rendering engine),
  // fall back to HTML width/height attributes so iframe sizes are detectable.
  let sizeForCheck = bounds;
  if (bounds.width === 0 && bounds.height === 0) {
    const attrW = parseInt(node.getAttribute("width") ?? "0", 10);
    const attrH = parseInt(node.getAttribute("height") ?? "0", 10);
    if (attrW > 0 || attrH > 0) {
      sizeForCheck = { ...bounds, width: attrW, height: attrH };
    }
  }
  return {
    bounds,
    standardAdSize: isStandardAdSize(sizeForCheck),
    sticky: isSticky(node),
    editorialMarker: hasEditorialMarker(node),
    navOrHeader: isNavOrHeader(node),
  };
}
