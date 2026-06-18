import { describe, it, expect, beforeEach } from "vitest";
import { MetricsReporter } from "./MetricsReporter";

describe("MetricsReporter", () => {
  let metrics: MetricsReporter;

  beforeEach(() => {
    metrics = new MetricsReporter();
  });

  it("returns 0 for an unseen event", () => {
    expect(metrics.get("candidate.emitted")).toBe(0);
  });

  it("increments a counter on each call", () => {
    metrics.increment("candidate.emitted");
    metrics.increment("candidate.emitted");
    expect(metrics.get("candidate.emitted")).toBe(2);
  });

  it("tracks multiple events independently", () => {
    metrics.increment("candidate.emitted");
    metrics.increment("candidate.below_threshold");
    metrics.increment("candidate.below_threshold");
    expect(metrics.get("candidate.emitted")).toBe(1);
    expect(metrics.get("candidate.below_threshold")).toBe(2);
  });

  it("tracks the four canonical pipeline events", () => {
    metrics.increment("candidate.emitted");
    metrics.increment("candidate.below_threshold");
    metrics.increment("snapshot.extraction_success");
    metrics.increment("snapshot.extraction_failed");
    expect(metrics.get("candidate.emitted")).toBe(1);
    expect(metrics.get("candidate.below_threshold")).toBe(1);
    expect(metrics.get("snapshot.extraction_success")).toBe(1);
    expect(metrics.get("snapshot.extraction_failed")).toBe(1);
  });

  it("resets all counters to zero", () => {
    metrics.increment("candidate.emitted");
    metrics.reset();
    expect(metrics.get("candidate.emitted")).toBe(0);
  });
});
