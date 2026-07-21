import { describe, it, expect } from "vitest";
import { score } from "./scorer";

describe("score", () => {
  describe("unlikely band (0.00–0.39)", () => {
    it("returns 0 for empty features", () => {
      expect(score({})).toBe(0);
    });

    it("single weak signal stays in unlikely band", () => {
      // cross_origin_iframe alone = 0.20
      expect(score({ cross_origin_iframe: 1 })).toBeCloseTo(0.20);
    });
  });

  describe("possible band (0.40–0.69)", () => {
    it("recommendation + cta + sticky = 0.48", () => {
      // 0.18 + 0.20 + 0.10 — cta_density raised from 0.15 in ticket 12.3
      expect(score({
        recommendation_language: 1,
        cta_density: 1,
        sticky_placement: 1,
      })).toBeCloseTo(0.48);
    });
  });

  describe("likely band (0.70–0.89)", () => {
    it("disclosure + ad attrs + cross-origin iframe = 0.85", () => {
      // 0.45 + 0.20 + 0.20
      expect(score({
        explicit_disclosure_label: 1,
        ad_attr_tokens: 1,
        cross_origin_iframe: 1,
      })).toBeCloseTo(0.85);
    });
  });

  describe("high-confidence band (0.90–1.00)", () => {
    it("strong signals clamped to 1.00", () => {
      // 0.45 + 0.20 + 0.20 + 0.18 = 1.03 → 1.00
      expect(score({
        explicit_disclosure_label: 1,
        ad_attr_tokens: 1,
        cross_origin_iframe: 1,
        recommendation_language: 1,
      })).toBe(1);
    });
  });

  describe("penalties", () => {
    it("negative signals reduce the score", () => {
      // 0.45 - 0.25 = 0.20
      expect(score({
        explicit_disclosure_label: 1,
        editorial_marker_penalty: 1,
      })).toBeCloseTo(0.20);
    });

    it("pure negative signal clamps to 0", () => {
      expect(score({ editorial_marker_penalty: 1 })).toBe(0);
    });
  });

  describe("partial signal values", () => {
    it("fractional value scales the contribution", () => {
      // 0.5 * 0.45 = 0.225
      expect(score({ explicit_disclosure_label: 0.5 })).toBeCloseTo(0.225);
    });
  });

  describe("unknown signal names", () => {
    it("ignores keys not in the registry", () => {
      expect(score({ not_a_real_signal: 1 })).toBe(0);
    });
  });
});
