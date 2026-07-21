import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractFeatures } from "./extract-features";
import { score } from "../scoring";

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
// Feature wiring — verify the FeatureSet keys for each fixture surface
// ---------------------------------------------------------------------------
describe("extractFeatures — feature wiring", () => {
  describe("#sponsored-card", () => {
    it("sets explicit_disclosure_label (text contains 'Sponsored')", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractFeatures(el)["explicit_disclosure_label"]).toBe(1);
    });

    it("sets ad_attr_tokens (class='native-ad ad-slot', data-sponsored)", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractFeatures(el)["ad_attr_tokens"]).toBe(1);
    });

    it("sets cta_density (contains 'Get a Free Quote')", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractFeatures(el)["cta_density"]).toBe(1);
    });

    it("does not set editorial_marker_penalty", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractFeatures(el)["editorial_marker_penalty"]).toBeUndefined();
    });

    it("does not set sticky_placement", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractFeatures(el)["sticky_placement"]).toBeUndefined();
    });
  });

  describe("#sticky-promo", () => {
    it("sets ad_attr_tokens (class='ad-banner')", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractFeatures(el)["ad_attr_tokens"]).toBe(1);
    });

    it("sets sticky_placement (position:fixed inline)", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractFeatures(el)["sticky_placement"]).toBe(1);
    });

    it("sets cta_density (contains 'Claim')", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractFeatures(el)["cta_density"]).toBe(1);
    });

    it("does not set explicit_disclosure_label", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractFeatures(el)["explicit_disclosure_label"]).toBeUndefined();
    });
  });

  describe("#editorial-recommendations", () => {
    it("sets editorial_marker_penalty (data-editorial attr)", () => {
      const el = document.getElementById("editorial-recommendations")!;
      expect(extractFeatures(el)["editorial_marker_penalty"]).toBe(1);
    });

    it("does not set ad_attr_tokens", () => {
      const el = document.getElementById("editorial-recommendations")!;
      expect(extractFeatures(el)["ad_attr_tokens"]).toBeUndefined();
    });

    it("does not set cta_density", () => {
      const el = document.getElementById("editorial-recommendations")!;
      expect(extractFeatures(el)["cta_density"]).toBeUndefined();
    });
  });

  describe("#sidebar-iframe", () => {
    it("sets explicit_disclosure_label (aria-label='Advertisement')", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractFeatures(el)["explicit_disclosure_label"]).toBe(1);
    });

    it("sets ad_attr_tokens from parent container (class='ad-slot', data-ad-unit)", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractFeatures(el)["ad_attr_tokens"]).toBe(1);
    });

    it("sets standard_ad_dimensions via HTML width/height attrs (300x250)", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractFeatures(el)["standard_ad_dimensions"]).toBe(1);
    });
  });
});

// ---------------------------------------------------------------------------
// Scoring checkpoint — verify ad-likelihood falls in the expected ranges
//
// happy-dom limitations:
//   - iframe src replaced with about:blank → cross_origin_iframe = 0
//   - no layout engine → getBoundingClientRect returns zeros (HTML attr fallback used)
//
// The full end-to-end range validation (expected.json) runs in ticket 10.1
// with a real browser that provides cross-origin detection and real layout.
// ---------------------------------------------------------------------------
describe("scoring checkpoint", () => {
  it("sticky-promo: score is in [0.70, 0.89] (likely band)", () => {
    // 12.4 added promotional_language, which fires on "Limited time ... half
    // price" — both urgency and price phrasing. The surface was 0.45 before.
    const el = document.getElementById("sticky-promo")!;
    const s = score(extractFeatures(el));
    expect(s).toBeGreaterThanOrEqual(0.70);
    expect(s).toBeLessThanOrEqual(0.89);
  });

  it("editorial-recommendations: score is in [0.00, 0.39] (unlikely band)", () => {
    const el = document.getElementById("editorial-recommendations")!;
    const s = score(extractFeatures(el));
    expect(s).toBeGreaterThanOrEqual(0.0);
    expect(s).toBeLessThanOrEqual(0.39);
  });

  it("sponsored-card: score is >= 0.75 in happy-dom (full 0.90+ range requires real browser)", () => {
    const el = document.getElementById("sponsored-card")!;
    const s = score(extractFeatures(el));
    expect(s).toBeGreaterThanOrEqual(0.75);
  });

  // Construct an unattached iframe with a real cross-origin URL to simulate
  // the real-browser case for sidebar-iframe (no network request — just URL parse).
  it("sidebar-iframe (constructed, cross-origin): score is in [0.90, 1.0] (high-confidence band)", () => {
    const container = document.createElement("div");
    container.className = "ad-slot";
    container.setAttribute("data-ad-unit", "sidebar-300x250");

    const iframe = document.createElement("iframe");
    iframe.setAttribute("src", "https://ads.doubleclick.example.com/slot?sz=300x250");
    iframe.setAttribute("width", "300");
    iframe.setAttribute("height", "250");
    iframe.setAttribute("aria-label", "Advertisement");
    container.appendChild(iframe); // parented but not in document → no network request

    const s = score(extractFeatures(iframe));
    expect(s).toBeGreaterThanOrEqual(0.90);
    expect(s).toBeLessThanOrEqual(1.0);
  });
});
