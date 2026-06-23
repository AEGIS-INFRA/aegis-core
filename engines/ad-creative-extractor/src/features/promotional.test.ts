import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractPromotionalFeatures } from "./promotional";

const fixturesDir = join(__dirname, "../../test/fixtures");

beforeAll(() => {
  const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = body.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
});

describe("extractPromotionalFeatures", () => {
  describe("ctaDensity", () => {
    it("is 1 for sponsored-card (contains 'get a free')", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractPromotionalFeatures(el).ctaDensity).toBe(1);
    });

    it("is 1 for sticky-promo (contains 'claim')", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractPromotionalFeatures(el).ctaDensity).toBe(1);
    });

    it("is 0 for editorial-recommendations (no CTA phrases)", () => {
      const el = document.getElementById("editorial-recommendations")!;
      expect(extractPromotionalFeatures(el).ctaDensity).toBe(0);
    });

    it("is 0 for sidebar-iframe (no text content)", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractPromotionalFeatures(el).ctaDensity).toBe(0);
    });

    it("caps at 1 even when multiple CTA phrases are present", () => {
      document.body.innerHTML = `
        <div id="multi-cta">Buy now or subscribe and download free trial today</div>
      `;
      const el = document.getElementById("multi-cta")!;
      expect(extractPromotionalFeatures(el).ctaDensity).toBe(1);
    });
  });

  describe("recommendationLanguage", () => {
    it("is false for all four fixture surfaces", () => {
      // Reload fixture since the previous test overwrote body.
      const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
      const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
      document.body.innerHTML = body.replace(
        /(<iframe[^>]*)\bsrc="[^"]*"/gi,
        '$1src="about:blank"'
      );

      for (const id of ["sponsored-card", "sticky-promo", "editorial-recommendations", "sidebar-iframe"]) {
        const el = document.getElementById(id)!;
        expect(extractPromotionalFeatures(el).recommendationLanguage, `${id} should be false`).toBe(false);
      }
    });

    it("fires on 'recommended for you'", () => {
      document.body.innerHTML = `<div id="t">Recommended for you based on your interests</div>`;
      const el = document.getElementById("t")!;
      expect(extractPromotionalFeatures(el).recommendationLanguage).toBe(true);
    });

    it("fires on 'you might also like'", () => {
      document.body.innerHTML = `<div id="t">You might also like these stories</div>`;
      const el = document.getElementById("t")!;
      expect(extractPromotionalFeatures(el).recommendationLanguage).toBe(true);
    });

    it("does not fire on plain editorial prose", () => {
      document.body.innerHTML = `<div id="t">Analysts say the trend reflects growing confidence in AI.</div>`;
      const el = document.getElementById("t")!;
      expect(extractPromotionalFeatures(el).recommendationLanguage).toBe(false);
    });
  });
});
