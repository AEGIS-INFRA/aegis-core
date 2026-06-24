import type { AdCandidate, CreativeSnapshotConsumer } from "../contracts";
import type { AegisExtractionConfig, DeepPartial } from "../config";
import { resolveConfig } from "../config";
import { MetricsReporter } from "../metrics/MetricsReporter";
import { SnapshotStore } from "../store/SnapshotStore";
import { extract } from "../extraction";

export class CreativeDetectionPipeline {
  private readonly config: AegisExtractionConfig;
  private readonly metrics: MetricsReporter;
  private readonly store: SnapshotStore;

  constructor(
    private readonly consumer: CreativeSnapshotConsumer,
    config?: DeepPartial<AegisExtractionConfig>,
    metrics?: MetricsReporter,
    store?: SnapshotStore
  ) {
    this.config = resolveConfig(config);
    this.metrics = metrics ?? new MetricsReporter();
    this.store = store ?? new SnapshotStore();
  }

  async process(candidate: AdCandidate, element?: Element): Promise<void> {
    this.metrics.increment("candidate.emitted");

    if (candidate.adLikelihood < this.config.detection.adLikelihoodThreshold) {
      this.metrics.increment("candidate.below_threshold");
      return;
    }

    try {
      const snapshot = extract(candidate, element);
      this.store.put(snapshot);
      await this.consumer.handle(snapshot, candidate);
      this.metrics.increment("snapshot.extraction_success");
    } catch {
      this.metrics.increment("snapshot.extraction_failed");
    }
  }

  getMetrics(): MetricsReporter {
    return this.metrics;
  }

  getStore(): SnapshotStore {
    return this.store;
  }
}
