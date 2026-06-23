import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractAttributeFeatures } from "./attributes";

const fixturesDir = join(__dirname, "../../test/fixtures");

beforeAll(() => {
  const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = body.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
});

describe("extractAttributeFeatures", () => {
  describe("adAttrTokens — class detection", () => {
    it("fires on ad-prefixed class tokens", () => {
      const el = document.getElementById("sponsored-card")!; // class="native-ad ad-slot"
      expect(extractAttributeFeatures(el).adAttrTokens).toBe(true);
    });

    it("fires on ad-banner class", () => {
      const el = document.getElementById("sticky-promo")!; // class="ad-banner"
      expect(extractAttributeFeatures(el).adAttrTokens).toBe(true);
    });

    it("does not fire on editorial class tokens", () => {
      const el = document.getElementById("editorial-recommendations")!; // class="editorial-block"
      expect(extractAttributeFeatures(el).adAttrTokens).toBe(false);
    });
  });

  describe("adAttrTokens — data-* attribute detection", () => {
    it("fires on data-sponsored attribute", () => {
      const el = document.getElementById("sponsored-card")!; // data-sponsored="true"
      expect(extractAttributeFeatures(el).adAttrTokens).toBe(true);
    });

    it("fires on data-ad-unit attribute", () => {
      const el = document.getElementById("sidebar-ad-slot")!; // data-ad-unit="..."
      expect(extractAttributeFeatures(el).adAttrTokens).toBe(true);
    });

    it("does not fire on non-ad data attributes", () => {
      const el = document.getElementById("editorial-recommendations")!; // data-editorial="true"
      expect(extractAttributeFeatures(el).adAttrTokens).toBe(false);
    });
  });

  describe("isIframe", () => {
    it("is true for an iframe element", () => {
      const el = document.getElementById("sidebar-iframe")!;
      expect(extractAttributeFeatures(el).isIframe).toBe(true);
    });

    it("is false for non-iframe elements", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractAttributeFeatures(el).isIframe).toBe(false);
    });
  });

  describe("crossOriginHint", () => {
    it("is true when iframe src is on a different origin", () => {
      // Use an unattached element to avoid happy-dom network requests.
      const iframe = document.createElement("iframe");
      iframe.setAttribute("src", "https://ads.doubleclick.example.com/slot");
      expect(extractAttributeFeatures(iframe).crossOriginHint).toBe(true);
    });

    it("is false for about:blank (fixture replaces srcs to prevent network calls)", () => {
      const el = document.getElementById("sidebar-iframe")!; // src replaced with about:blank
      expect(extractAttributeFeatures(el).crossOriginHint).toBe(false);
    });

    it("is false for non-iframe elements", () => {
      const el = document.getElementById("sponsored-card")!;
      expect(extractAttributeFeatures(el).crossOriginHint).toBe(false);
    });
  });
});
