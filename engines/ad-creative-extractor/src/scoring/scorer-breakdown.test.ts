import { describe, it, expect } from "vitest";
import { scoreWithBreakdown } from "./scorer";

describe("scoreWithBreakdown", () => {
  it("returns no signals for empty features", () => {
    const { score, signals } = scoreWithBreakdown({});
    expect(score).toBe(0);
    expect(signals).toHaveLength(0);
  });

  it("omits signals with value 0", () => {
    const { signals } = scoreWithBreakdown({ explicit_disclosure_label: 0 });
    expect(signals).toHaveLength(0);
  });

  it("signal contributions sum to the unclamped score", () => {
    const features = {
      explicit_disclosure_label: 1,
      ad_attr_tokens: 1,
      editorial_marker_penalty: 1,
    };
    const { score, signals } = scoreWithBreakdown(features);
    const contributionSum = signals.reduce((acc, s) => acc + s.contribution, 0);

    // unclamped = 0.45 + 0.20 - 0.25 = 0.40; within [0,1] so score equals sum
    expect(contributionSum).toBeCloseTo(score);
  });

  it("contributions reconcile when clamping kicks in", () => {
    // All positives: 0.45+0.20+0.20+0.18+0.15+0.10+0.08+0.08 = 1.44 → clamped to 1.0
    const features = {
      explicit_disclosure_label: 1,
      ad_attr_tokens: 1,
      cross_origin_iframe: 1,
      recommendation_language: 1,
      cta_density: 1,
      sticky_placement: 1,
      standard_ad_dimensions: 1,
      late_mutation: 1,
    };
    const { score, signals } = scoreWithBreakdown(features);
    const contributionSum = signals.reduce((acc, s) => acc + s.contribution, 0);

    expect(score).toBe(1);
    expect(contributionSum).toBeCloseTo(1.44); // raw sum before clamping
  });

  it("each fired signal has a non-empty explanation", () => {
    const { signals } = scoreWithBreakdown({
      explicit_disclosure_label: 1,
      editorial_marker_penalty: 1,
    });
    for (const signal of signals) {
      expect(signal.explanation.length).toBeGreaterThan(0);
    }
  });

  it("positive signal explanation mentions raising likelihood", () => {
    const { signals } = scoreWithBreakdown({ explicit_disclosure_label: 1 });
    const s = signals[0];
    expect(s).toBeDefined();
    expect(s!.explanation).toContain("raised");
  });

  it("negative signal explanation mentions lowering likelihood", () => {
    const { signals } = scoreWithBreakdown({
      explicit_disclosure_label: 1,
      editorial_marker_penalty: 1,
    });
    const penalty = signals.find((s) => s.name === "editorial_marker_penalty");
    expect(penalty).toBeDefined();
    expect(penalty!.explanation).toContain("lowered");
    expect(penalty!.contribution).toBeLessThan(0);
  });

  it("each signal carries the correct value, weight, and contribution", () => {
    const { signals } = scoreWithBreakdown({ explicit_disclosure_label: 0.5 });
    const s = signals[0];
    expect(s).toBeDefined();
    expect(s!.value).toBe(0.5);
    expect(s!.weight).toBe(0.45);
    expect(s!.contribution).toBeCloseTo(0.225);
  });
});
