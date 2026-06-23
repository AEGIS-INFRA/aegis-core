import { describe, it, expect } from "vitest";
import { resolveConfig } from "./resolve";

describe("resolveConfig", () => {
  describe("defaults", () => {
    it("uses 0.40 as the default adLikelihoodThreshold", () => {
      expect(resolveConfig().detection.adLikelihoodThreshold).toBe(0.40);
    });

    it("defaults captureScreenshot to false", () => {
      expect(resolveConfig().creativeExtraction.captureScreenshot).toBe(false);
    });

    it("returns valid config when called with no arguments", () => {
      const config = resolveConfig();
      expect(config.detection).toBeDefined();
      expect(config.creativeExtraction).toBeDefined();
    });
  });

  describe("overrides", () => {
    it("accepts a custom adLikelihoodThreshold", () => {
      const config = resolveConfig({ detection: { adLikelihoodThreshold: 0.7 } });
      expect(config.detection.adLikelihoodThreshold).toBe(0.7);
    });

    it("accepts captureScreenshot: true", () => {
      const config = resolveConfig({ creativeExtraction: { captureScreenshot: true } });
      expect(config.creativeExtraction.captureScreenshot).toBe(true);
    });

    it("leaves unspecified fields at their defaults", () => {
      const config = resolveConfig({ detection: { adLikelihoodThreshold: 0.6 } });
      expect(config.creativeExtraction.captureScreenshot).toBe(false);
    });
  });

  describe("validation", () => {
    it("throws RangeError when threshold is below 0", () => {
      expect(() =>
        resolveConfig({ detection: { adLikelihoodThreshold: -0.1 } })
      ).toThrow(RangeError);
    });

    it("throws RangeError when threshold is above 1", () => {
      expect(() =>
        resolveConfig({ detection: { adLikelihoodThreshold: 1.1 } })
      ).toThrow(RangeError);
    });

    it("accepts threshold at the boundary values 0 and 1", () => {
      expect(() =>
        resolveConfig({ detection: { adLikelihoodThreshold: 0 } })
      ).not.toThrow();
      expect(() =>
        resolveConfig({ detection: { adLikelihoodThreshold: 1 } })
      ).not.toThrow();
    });
  });
});
