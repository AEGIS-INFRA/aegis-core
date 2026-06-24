import type { AdCandidate, CreativeSnapshotConsumer } from "../contracts";
import type { AegisExtractionConfig, DeepPartial } from "../config";
import type { CreativeEventListener } from "../events";
import { resolveConfig } from "../config";
import { MetricsReporter } from "../metrics/MetricsReporter";
import { SnapshotStore } from "../store/SnapshotStore";
import { ContentHashCache } from "../store/ContentHashCache";
import { contentHash } from "../util";
import { extract } from "../extraction";

function creativeContentKey(candidate: AdCandidate, element?: Element): string {
  const tag = candidate.source.tagName ?? "";
  const text = element?.textContent?.slice(0, 200) ?? "";
  const hint = candidate.source.frameOriginHint ?? "";
  return `${tag}|${text}|${hint}`;
}

export class CreativeDetectionPipeline {
  private readonly config: AegisExtractionConfig;
  private readonly metrics: MetricsReporter;
  private readonly store: SnapshotStore;
  private readonly dedupeCache: ContentHashCache;
  private readonly eventListener: CreativeEventListener | undefined;

  constructor(
    private readonly consumer: CreativeSnapshotConsumer,
    config?: DeepPartial<AegisExtractionConfig>,
    metrics?: MetricsReporter,
    store?: SnapshotStore,
    dedupeCache?: ContentHashCache,
    eventListener?: CreativeEventListener
  ) {
    this.config = resolveConfig(config);
    this.metrics = metrics ?? new MetricsReporter();
    this.store = store ?? new SnapshotStore();
    this.dedupeCache = dedupeCache ?? new ContentHashCache();
    this.eventListener = eventListener;
  }

  async process(candidate: AdCandidate, element?: Element): Promise<void> {
    this.metrics.increment("candidate.emitted");

    if (candidate.adLikelihood < this.config.detection.adLikelihoodThreshold) {
      this.metrics.increment("candidate.below_threshold");
      return;
    }

    this.eventListener?.onDetected?.({
      adLikelihood: candidate.adLikelihood,
      accessMode: candidate.accessMode,
      placement: candidate.bounds,
    });

    const hash = contentHash(creativeContentKey(candidate, element));
    if (this.dedupeCache.isFresh(hash, this.config.creativeExtraction.dedupeWindowMs)) {
      return;
    }
    this.dedupeCache.record(hash);

    try {
      const snapshot = extract(candidate, element);
      this.store.put(snapshot);
      await this.consumer.handle(snapshot, candidate);
      this.metrics.increment("snapshot.extraction_success");
      this.eventListener?.onExtracted?.({
        snapshotType: snapshot.snapshotType,
        hasText: snapshot.domText !== undefined || snapshot.accessibleText !== undefined,
        hasImage: (snapshot.imageRefs?.length ?? 0) > 0 || snapshot.visualCapture !== undefined,
        extractionNotes: snapshot.extractionNotes,
      });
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
