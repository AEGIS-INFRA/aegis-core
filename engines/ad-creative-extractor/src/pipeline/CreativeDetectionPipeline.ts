import type { AdCandidate, CreativeSnapshotConsumer } from "../contracts";
import type { AegisExtractionConfig, DeepPartial } from "../config";
import { resolveConfig } from "../config";
import { MetricsReporter } from "../metrics/MetricsReporter";
import { extract } from "../extraction";

export class CreativeDetectionPipeline {
  private readonly config: AegisExtractionConfig;
  private readonly metrics: MetricsReporter;

  constructor(
    private readonly consumer: CreativeSnapshotConsumer,
    config?: DeepPartial<AegisExtractionConfig>,
    metrics?: MetricsReporter
  ) {
    this.config = resolveConfig(config);
    this.metrics = metrics ?? new MetricsReporter();
  }

  async process(candidate: AdCandidate, element?: Element): Promise<void> {
    this.metrics.increment("candidate.emitted");

    if (candidate.adLikelihood < this.config.detection.adLikelihoodThreshold) {
      this.metrics.increment("candidate.below_threshold");
      return;
    }

    try {
      const snapshot = extract(candidate, element);
      await this.consumer.handle(snapshot, candidate);
      this.metrics.increment("snapshot.extraction_success");
    } catch {
      this.metrics.increment("snapshot.extraction_failed");
    }
  }

  getMetrics(): MetricsReporter {
    return this.metrics;
  }
}
