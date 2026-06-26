import type { CreativeSnapshotConsumer } from "../contracts";
import type { AegisExtractionConfig, DeepPartial } from "../config";
import type { CreativeEventListener } from "../events";
import type { PageObserverConfig } from "../observer";
import { CandidateDetector } from "../detector";
import { CreativeDetectionPipeline } from "../pipeline";
import { MetricsReporter } from "../metrics";
import { SnapshotStore } from "../store";
import { ContentHashCache } from "../store";

export interface OrchestratorOptions {
  metrics?: MetricsReporter;
  store?: SnapshotStore;
  dedupeCache?: ContentHashCache;
  eventListener?: CreativeEventListener;
  observerConfig?: Partial<PageObserverConfig>;
}

/**
 * The single public entry point. Wires the detection half (CandidateDetector →
 * scored AdCandidates) into the extraction half (CreativeDetectionPipeline →
 * stored, consumed CreativeSnapshots).
 *
 * `scan()` performs a one-shot pass over the current document body: it runs the
 * detector's initial scan, feeds every emitted candidate through the pipeline,
 * and resolves once all extractions have settled.
 */
export class AegisDetectionOrchestrator {
  private readonly detector: CandidateDetector;
  private readonly pipeline: CreativeDetectionPipeline;
  private pending: Promise<void>[] = [];

  constructor(
    consumer: CreativeSnapshotConsumer,
    config?: DeepPartial<AegisExtractionConfig>,
    options?: OrchestratorOptions
  ) {
    this.pipeline = new CreativeDetectionPipeline(
      consumer,
      config,
      options?.metrics,
      options?.store,
      options?.dedupeCache,
      options?.eventListener
    );
    this.detector = new CandidateDetector(config, options?.observerConfig);
    this.detector.onCandidate((candidate, element) => {
      this.pending.push(this.pipeline.process(candidate, element));
    });
  }

  /** One-shot scan of the current document body. Resolves when every detected
   *  candidate has been processed by the pipeline. */
  async scan(): Promise<void> {
    this.pending = [];
    this.detector.start();
    // Initial scan is synchronous; stop mutation observing so this stays one-shot.
    this.detector.stop();
    await Promise.all(this.pending);
  }

  getStore(): SnapshotStore {
    return this.pipeline.getStore();
  }

  getMetrics(): MetricsReporter {
    return this.pipeline.getMetrics();
  }
}
