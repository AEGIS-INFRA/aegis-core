import { describe, it, expect } from "vitest";
import { SIGNAL_REGISTRY } from "./signal-registry";

describe("SIGNAL_REGISTRY", () => {
  it("matches snapshot", () => {
    expect(SIGNAL_REGISTRY).toMatchInlineSnapshot(`
      [
        {
          "kind": "positive",
          "name": "explicit_disclosure_label",
          "weight": 0.45,
        },
        {
          "kind": "positive",
          "name": "ad_attr_tokens",
          "weight": 0.2,
        },
        {
          "kind": "positive",
          "name": "cross_origin_iframe",
          "weight": 0.2,
        },
        {
          "kind": "positive",
          "name": "recommendation_language",
          "weight": 0.18,
        },
        {
          "kind": "positive",
          "name": "promotional_language",
          "weight": 0.25,
        },
        {
          "kind": "positive",
          "name": "weak_disclosure_label",
          "weight": 0.25,
        },
        {
          "kind": "positive",
          "name": "cta_density",
          "weight": 0.15,
        },
        {
          "kind": "positive",
          "name": "sticky_placement",
          "weight": 0.1,
        },
        {
          "kind": "positive",
          "name": "standard_ad_dimensions",
          "weight": 0.08,
        },
        {
          "kind": "positive",
          "name": "late_mutation",
          "weight": 0.08,
        },
        {
          "kind": "negative",
          "name": "editorial_marker_penalty",
          "weight": 0.25,
        },
        {
          "kind": "negative",
          "name": "nav_or_header_penalty",
          "weight": 0.2,
        },
      ]
    `);
  });

  it("has 10 positive and 2 negative signals", () => {
    const positive = SIGNAL_REGISTRY.filter((s) => s.kind === "positive");
    const negative = SIGNAL_REGISTRY.filter((s) => s.kind === "negative");
    expect(positive).toHaveLength(10);
    expect(negative).toHaveLength(2);
  });

  it("has unique signal names", () => {
    const names = SIGNAL_REGISTRY.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("all weights are positive numbers", () => {
    for (const signal of SIGNAL_REGISTRY) {
      expect(signal.weight).toBeGreaterThan(0);
    }
  });
});
