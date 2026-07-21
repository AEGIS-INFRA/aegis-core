import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractDisclosureFeatures } from "./disclosure";

const fixturesDir = join(__dirname, "../../test/fixtures");

beforeAll(() => {
  const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = body.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
});

describe("extractDisclosureFeatures", () => {
  describe("#sponsored-card", () => {
    it("detects explicit disclosure from visible text", () => {
      const el = document.getElementById("sponsored-card")!;
      const { explicitDisclosure } = extractDisclosureFeatures(el);
      expect(explicitDisclosure).toBe(true);
    });

    it("detects accessibility label from aria-label", () => {
      const el = document.getElementById("sponsored-card")!;
      const { accessibilityLabel } = extractDisclosureFeatures(el);
      expect(accessibilityLabel).toBe(true);
    });

    it("has no nearby disclosure (disclosure is within the node itself)", () => {
      const el = document.getElementById("sponsored-card")!;
      const { nearbyDisclosure } = extractDisclosureFeatures(el);
      expect(nearbyDisclosure).toBe(false);
    });
  });

  describe("#sidebar-iframe", () => {
    it("detects accessibility label from aria-label on the iframe", () => {
      const el = document.getElementById("sidebar-iframe")!;
      const { accessibilityLabel } = extractDisclosureFeatures(el);
      expect(accessibilityLabel).toBe(true);
    });

    it("has no explicit disclosure (iframe text content is empty)", () => {
      const el = document.getElementById("sidebar-iframe")!;
      const { explicitDisclosure } = extractDisclosureFeatures(el);
      expect(explicitDisclosure).toBe(false);
    });
  });

  describe("#sticky-promo", () => {
    it("returns all false — no disclosure signals present", () => {
      const el = document.getElementById("sticky-promo")!;
      expect(extractDisclosureFeatures(el)).toEqual({
        explicitDisclosure: false,
        accessibilityLabel: false,
        nearbyDisclosure: false,
        weakDisclosure: false,
      });
    });
  });

  describe("#editorial-recommendations", () => {
    it("returns all false — editorial aria-label does not match keywords", () => {
      const el = document.getElementById("editorial-recommendations")!;
      expect(extractDisclosureFeatures(el)).toEqual({
        explicitDisclosure: false,
        accessibilityLabel: false,
        nearbyDisclosure: false,
        weakDisclosure: false,
      });
    });
  });

  describe("nearby disclosure", () => {
    it("fires when a sibling carries a disclosure label", () => {
      document.body.innerHTML = `
        <div id="wrapper">
          <div id="label">Sponsored</div>
          <div id="target">Ad content</div>
        </div>
      `;
      const target = document.getElementById("target")!;
      const { nearbyDisclosure } = extractDisclosureFeatures(target);
      expect(nearbyDisclosure).toBe(true);
    });

    it("fires when the parent aria-label carries a disclosure keyword", () => {
      document.body.innerHTML = `
        <div id="wrapper" aria-label="Advertisement slot">
          <div id="target">Content here</div>
        </div>
      `;
      const target = document.getElementById("target")!;
      const { nearbyDisclosure } = extractDisclosureFeatures(target);
      expect(nearbyDisclosure).toBe(true);
    });
  });
});
