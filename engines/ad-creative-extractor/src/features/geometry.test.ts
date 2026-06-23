import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import {
  extractGeometryFeatures,
  getBounds,
  isStandardAdSize,
  isSticky,
  hasEditorialMarker,
  isNavOrHeader,
} from "./geometry";

const fixturesDir = join(__dirname, "../../test/fixtures");

beforeAll(() => {
  const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = body.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
});

// ---------------------------------------------------------------------------
// isStandardAdSize
// ---------------------------------------------------------------------------
describe("isStandardAdSize", () => {
  it("returns true for 300x250 (Medium Rectangle)", () => {
    expect(isStandardAdSize({ x: 0, y: 0, width: 300, height: 250 })).toBe(true);
  });

  it("returns true for 728x90 (Leaderboard)", () => {
    expect(isStandardAdSize({ x: 0, y: 0, width: 728, height: 90 })).toBe(true);
  });

  it("returns true for 320x50 (Mobile Banner)", () => {
    expect(isStandardAdSize({ x: 0, y: 0, width: 320, height: 50 })).toBe(true);
  });

  it("returns false for arbitrary size", () => {
    expect(isStandardAdSize({ x: 0, y: 0, width: 400, height: 200 })).toBe(false);
  });

  it("returns false for zero size", () => {
    expect(isStandardAdSize({ x: 0, y: 0, width: 0, height: 0 })).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// getBounds
// ---------------------------------------------------------------------------
describe("getBounds", () => {
  it("returns a Bounds record with numeric fields", () => {
    const el = document.getElementById("sponsored-card")!;
    const b = getBounds(el);
    expect(typeof b.x).toBe("number");
    expect(typeof b.y).toBe("number");
    expect(typeof b.width).toBe("number");
    expect(typeof b.height).toBe("number");
  });
});

// ---------------------------------------------------------------------------
// isSticky
// ---------------------------------------------------------------------------
describe("isSticky", () => {
  it("returns true for sticky-promo (inline position:fixed)", () => {
    const el = document.getElementById("sticky-promo")!;
    expect(isSticky(el)).toBe(true);
  });

  it("returns false for sponsored-card (no sticky style)", () => {
    const el = document.getElementById("sponsored-card")!;
    expect(isSticky(el)).toBe(false);
  });

  it("returns true for an element with position:sticky inline", () => {
    const div = document.createElement("div");
    div.style.position = "sticky";
    expect(isSticky(div)).toBe(true);
  });

  it("returns false for an element with position:relative", () => {
    const div = document.createElement("div");
    div.style.position = "relative";
    expect(isSticky(div)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// hasEditorialMarker
// ---------------------------------------------------------------------------
describe("hasEditorialMarker", () => {
  it("returns true for editorial-recommendations (has data-editorial attr)", () => {
    const el = document.getElementById("editorial-recommendations")!;
    expect(hasEditorialMarker(el)).toBe(true);
  });

  it("returns false for sponsored-card", () => {
    const el = document.getElementById("sponsored-card")!;
    expect(hasEditorialMarker(el)).toBe(false);
  });

  it("returns true for element with editorial class token", () => {
    const div = document.createElement("div");
    div.className = "editorial-block";
    expect(hasEditorialMarker(div)).toBe(true);
  });

  it("detects editorial marker on ancestor (up to 3 levels)", () => {
    const outer = document.createElement("div");
    outer.setAttribute("data-editorial", "true");
    const middle = document.createElement("div");
    const inner = document.createElement("div");
    outer.appendChild(middle);
    middle.appendChild(inner);
    expect(hasEditorialMarker(inner)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// isNavOrHeader
// ---------------------------------------------------------------------------
describe("isNavOrHeader", () => {
  it("returns false for sponsored-card", () => {
    const el = document.getElementById("sponsored-card")!;
    expect(isNavOrHeader(el)).toBe(false);
  });

  it("returns true for a NAV element", () => {
    const nav = document.createElement("nav");
    expect(isNavOrHeader(nav)).toBe(true);
  });

  it("returns true for a HEADER element", () => {
    const header = document.createElement("header");
    expect(isNavOrHeader(header)).toBe(true);
  });

  it("returns true for element with role=navigation", () => {
    const div = document.createElement("div");
    div.setAttribute("role", "navigation");
    expect(isNavOrHeader(div)).toBe(true);
  });

  it("detects nav ancestor (up to 3 levels)", () => {
    const nav = document.createElement("nav");
    const child = document.createElement("div");
    nav.appendChild(child);
    expect(isNavOrHeader(child)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// extractGeometryFeatures — fixture surfaces
// ---------------------------------------------------------------------------
describe("extractGeometryFeatures", () => {
  describe("sidebar-iframe", () => {
    it("detects standard ad size via HTML attributes (300x250)", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractGeometryFeatures(el).standardAdSize).toBe(true);
    });

    it("is not sticky", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractGeometryFeatures(el).sticky).toBe(false);
    });

    it("has no editorial marker", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractGeometryFeatures(el).editorialMarker).toBe(false);
    });
  });

  describe("sponsored-card", () => {
    it("is not a standard ad size (no explicit dimensions)", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractGeometryFeatures(el).standardAdSize).toBe(false);
    });

    it("is not sticky", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractGeometryFeatures(el).sticky).toBe(false);
    });

    it("has no editorial marker", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractGeometryFeatures(el).editorialMarker).toBe(false);
    });
  });

  describe("sticky-promo", () => {
    it("is sticky (position:fixed in inline style)", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractGeometryFeatures(el).sticky).toBe(true);
    });

    it("has no editorial marker", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractGeometryFeatures(el).editorialMarker).toBe(false);
    });
  });

  describe("editorial-recommendations", () => {
    it("has editorial marker (data-editorial attr)", () => {
      const el = document.getElementById("editorial-recommendations")!;
      expect(extractGeometryFeatures(el).editorialMarker).toBe(true);
    });

    it("is not sticky", () => {
      const el = document.getElementById("editorial-recommendations")!;
      expect(extractGeometryFeatures(el).sticky).toBe(false);
    });
  });
});
