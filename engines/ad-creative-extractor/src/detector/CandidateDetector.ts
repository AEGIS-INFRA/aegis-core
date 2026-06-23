import type { AdCandidate, AccessMode } from "../contracts";
import type { AegisExtractionConfig, DeepPartial } from "../config";
import { resolveConfig } from "../config";
import { extractFeatures } from "../features";
import { scoreWithBreakdown } from "../scoring";
import { getBounds } from "../features/geometry";
import { newEphemeralId, nowEpochMs } from "../util";
import { PageObserver } from "../observer";
import type { PageObserverConfig } from "../observer";
import { groupCandidates } from "../grouper";
import type { ScoredElement } from "../grouper";

export type CandidateCallback = (candidate: AdCandidate) => void;

export class CandidateDetector {
  private readonly config: AegisExtractionConfig;
  private readonly observer: PageObserver;
  private candidateCb: CandidateCallback | null = null;
  private emittedCount = 0;

  constructor(
    config?: DeepPartial<AegisExtractionConfig>,
    observerConfig?: Partial<PageObserverConfig>
  ) {
    this.config = resolveConfig(config);
    this.observer = new PageObserver(observerConfig);
  }

  onCandidate(cb: CandidateCallback): void {
    this.candidateCb = cb;
  }

  start(): void {
    this.observer.start((elements) => this.evaluateBatch(elements));
  }

  stop(): void {
    this.observer.stop();
    this.emittedCount = 0;
  }

  private evaluateBatch(elements: Element[]): void {
    const { adLikelihoodThreshold, maxCandidatesPerView, deferBelowScore } =
      this.config.detection;

    const raw: ScoredElement[] = [];

    for (const node of elements) {
      if (this.emittedCount + raw.length >= maxCandidatesPerView) break;

      const features = extractFeatures(node);
      const { score, signals } = scoreWithBreakdown(features);

      if (score < adLikelihoodThreshold) continue;

      // Under load: skip low-confidence candidates to reserve cap for high-confidence ones.
      const underLoad =
        this.emittedCount + raw.length >= Math.floor(maxCandidatesPerView / 2);
      if (underLoad && score < deferBelowScore) continue;

      const crossOrigin = (features["cross_origin_iframe"] ?? 0) > 0;
      const isIframe = node.tagName === "IFRAME";

      const accessMode: AccessMode =
        isIframe && crossOrigin
          ? "cross_origin_iframe_metadata_only"
          : "dom_subtree_accessible";

      raw.push({
        element: node,
        candidate: {
          candidateId: newEphemeralId(),
          adLikelihood: score,
          accessMode,
          bounds: getBounds(node),
          coordinateSpace: "viewport",
          signals,
          source: {
            tagName: node.tagName.toLowerCase(),
            discoveredAtEpochMs: nowEpochMs(),
          },
        },
      });
    }

    const grouped = groupCandidates(raw);

    for (const candidate of grouped) {
      if (this.emittedCount >= maxCandidatesPerView) break;
      this.emittedCount++;
      this.candidateCb?.(candidate);
    }
  }
}
