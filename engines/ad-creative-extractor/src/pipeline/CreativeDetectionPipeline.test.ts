import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { CreativeDetectionPipeline } from "./CreativeDetectionPipeline";
import { MetricsReporter } from "../metrics/MetricsReporter";
import { ContentHashCache } from "../store/ContentHashCache";
import type { AdCandidate, CreativeSnapshot, CreativeSnapshotConsumer } from "../contracts";
import type { CreativeEventListener, DetectedEvent, ExtractedEvent } from "../events";

const makeCandidate = (adLikelihood: number): AdCandidate => ({
  candidateId: "eph_test",
  adLikelihood,
  accessMode: "dom_subtree_accessible",
  bounds: { x: 0, y: 0, width: 300, height: 250 },
  coordinateSpace: "viewport",
  signals: [],
  source: { discoveredAtEpochMs: Date.now() },
});

const makeConsumer = (): CreativeSnapshotConsumer & { snapshots: CreativeSnapshot[] } => {
  const snapshots: CreativeSnapshot[] = [];
  return {
    snapshots,
    handle: vi.fn(async (snapshot: CreativeSnapshot) => {
      snapshots.push(snapshot);
    }),
  };
};

describe("CreativeDetectionPipeline", () => {
  let metrics: MetricsReporter;
  let consumer: ReturnType<typeof makeConsumer>;
  let pipeline: CreativeDetectionPipeline;

  beforeEach(() => {
    metrics = new MetricsReporter();
    consumer = makeConsumer();
    pipeline = new CreativeDetectionPipeline(consumer, {}, metrics);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("threshold gate", () => {
    it("drops candidates below the threshold and does not call the consumer", async () => {
      await pipeline.process(makeCandidate(0.39));
      expect(consumer.handle).not.toHaveBeenCalled();
    });

    it("increments candidate.below_threshold for dropped candidates", async () => {
      await pipeline.process(makeCandidate(0.39));
      expect(metrics.get("candidate.below_threshold")).toBe(1);
    });

    it("passes candidates at or above the threshold to the extractor", async () => {
      await pipeline.process(makeCandidate(0.40));
      expect(consumer.handle).toHaveBeenCalledOnce();
    });
  });

  describe("extraction and consumer", () => {
    it("calls the consumer with a valid snapshot", async () => {
      await pipeline.process(makeCandidate(0.91));
      const snapshot = consumer.snapshots[0];
      expect(snapshot).toBeDefined();
      expect(snapshot?.snapshotType).toBe("metadata_only");
    });

    it("snapshot carries the candidateId through", async () => {
      const candidate = makeCandidate(0.91);
      await pipeline.process(candidate);
      expect(consumer.snapshots[0]?.candidateId).toBe(candidate.candidateId);
    });

    it("increments snapshot.extraction_success on a clean run", async () => {
      await pipeline.process(makeCandidate(0.91));
      expect(metrics.get("snapshot.extraction_success")).toBe(1);
    });
  });

  describe("metrics", () => {
    it("increments candidate.emitted for every candidate regardless of threshold", async () => {
      await pipeline.process(makeCandidate(0.20));
      await pipeline.process(makeCandidate(0.91));
      expect(metrics.get("candidate.emitted")).toBe(2);
    });

    it("increments snapshot.extraction_failed when the consumer throws", async () => {
      (consumer.handle as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("boom"));
      await pipeline.process(makeCandidate(0.91));
      expect(metrics.get("snapshot.extraction_failed")).toBe(1);
      expect(metrics.get("snapshot.extraction_success")).toBe(0);
    });
  });

  describe("config", () => {
    it("respects a custom adLikelihoodThreshold", async () => {
      const strict = new CreativeDetectionPipeline(
        consumer,
        { detection: { adLikelihoodThreshold: 0.80 } },
        metrics
      );
      await strict.process(makeCandidate(0.70));
      expect(consumer.handle).not.toHaveBeenCalled();
    });
  });

  describe("store", () => {
    it("extracted snapshot is retrievable from getStore()", async () => {
      await pipeline.process(makeCandidate(0.91));
      const snap = consumer.snapshots[0];
      expect(snap).toBeDefined();
      expect(pipeline.getStore().get(snap!.snapshotId)).toBe(snap);
    });

    it("below-threshold candidates are not stored", async () => {
      await pipeline.process(makeCandidate(0.20));
      expect(pipeline.getStore().size()).toBe(0);
    });

    it("accepts an injected SnapshotStore", async () => {
      const { SnapshotStore } = await import("../store/SnapshotStore");
      const store = new SnapshotStore();
      const p = new CreativeDetectionPipeline(consumer, {}, metrics, store);
      await p.process(makeCandidate(0.91));
      expect(store.size()).toBe(1);
    });
  });

  describe("dedup cache", () => {
    it("second call with same content is silently skipped", async () => {
      const el = document.createElement("div");
      el.textContent = "Buy now — limited offer";
      await pipeline.process(makeCandidate(0.91), el);
      await pipeline.process(makeCandidate(0.91), el);
      expect(consumer.handle).toHaveBeenCalledOnce();
    });

    it("different content is not deduplicated", async () => {
      const el1 = document.createElement("div");
      el1.textContent = "Ad copy A";
      const el2 = document.createElement("div");
      el2.textContent = "Ad copy B";
      await pipeline.process(makeCandidate(0.91), el1);
      await pipeline.process(makeCandidate(0.91), el2);
      expect(consumer.handle).toHaveBeenCalledTimes(2);
    });

    it("same content is re-extracted after the dedup window expires", async () => {
      vi.useFakeTimers();
      const el = document.createElement("div");
      el.textContent = "Sponsored content";
      await pipeline.process(makeCandidate(0.91), el);
      vi.advanceTimersByTime(30_001);
      await pipeline.process(makeCandidate(0.91), el);
      expect(consumer.handle).toHaveBeenCalledTimes(2);
    });

    it("accepts an injected ContentHashCache", async () => {
      const cache = new ContentHashCache();
      const p = new CreativeDetectionPipeline(consumer, {}, metrics, undefined, cache);
      const el = document.createElement("div");
      el.textContent = "inject test";
      await p.process(makeCandidate(0.91), el);
      await p.process(makeCandidate(0.91), el);
      expect(consumer.handle).toHaveBeenCalledOnce();
    });

    it("below-threshold candidates bypass the cache entirely", async () => {
      const el = document.createElement("div");
      el.textContent = "Low score content";
      await pipeline.process(makeCandidate(0.20), el);
      await pipeline.process(makeCandidate(0.20), el);
      expect(consumer.handle).not.toHaveBeenCalled();
      expect(metrics.get("candidate.below_threshold")).toBe(2);
    });
  });

  describe("event listener", () => {
    function makeListener() {
      const detected: DetectedEvent[] = [];
      const extracted: ExtractedEvent[] = [];
      const listener: CreativeEventListener = {
        onDetected: vi.fn((e) => detected.push(e)),
        onExtracted: vi.fn((e) => extracted.push(e)),
      };
      return { listener, detected, extracted };
    }

    it("onDetected fires once per candidate that clears the threshold", async () => {
      const { listener, detected } = makeListener();
      const p = new CreativeDetectionPipeline(consumer, {}, metrics, undefined, undefined, listener);
      await p.process(makeCandidate(0.91));
      expect(detected).toHaveLength(1);
      expect(detected[0]?.adLikelihood).toBe(0.91);
      expect(detected[0]?.accessMode).toBe("dom_subtree_accessible");
    });

    it("onDetected does not fire for below-threshold candidates", async () => {
      const { listener, detected } = makeListener();
      const p = new CreativeDetectionPipeline(consumer, {}, metrics, undefined, undefined, listener);
      await p.process(makeCandidate(0.20));
      expect(detected).toHaveLength(0);
    });

    it("onExtracted fires after successful extraction", async () => {
      const { listener, extracted } = makeListener();
      const p = new CreativeDetectionPipeline(consumer, {}, metrics, undefined, undefined, listener);
      await p.process(makeCandidate(0.91));
      expect(extracted).toHaveLength(1);
      expect(extracted[0]?.snapshotType).toBe("metadata_only");
      expect(typeof extracted[0]?.hasText).toBe("boolean");
      expect(typeof extracted[0]?.hasImage).toBe("boolean");
    });

    it("onExtracted hasText is true when domText is present", async () => {
      const { listener, extracted } = makeListener();
      const p = new CreativeDetectionPipeline(consumer, {}, metrics, undefined, undefined, listener);
      const el = document.createElement("div");
      el.textContent = "Buy this product now";
      const c = { ...makeCandidate(0.91), accessMode: "dom_subtree_accessible" as const };
      await p.process(c, el);
      expect(extracted[0]?.hasText).toBe(true);
    });

    it("pipeline works normally with no event listener provided", async () => {
      await pipeline.process(makeCandidate(0.91));
      expect(consumer.handle).toHaveBeenCalledOnce();
    });
  });
});
