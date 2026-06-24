import { describe, it, expect, vi, beforeEach } from "vitest";
import { CreativeDetectionPipeline } from "./CreativeDetectionPipeline";
import { MetricsReporter } from "../metrics/MetricsReporter";
import type { AdCandidate, CreativeSnapshot, CreativeSnapshotConsumer } from "../contracts";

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
});
