import type { AdCandidate, AccessMode } from "../contracts";
import type { AegisExtractionConfig, DeepPartial } from "../config";
import { resolveConfig } from "../config";
import { extractFeatures } from "../features";
import { scoreWithBreakdown } from "../scoring";
import { getBounds } from "../features/geometry";
import { newEphemeralId, nowEpochMs, contentHash } from "../util";
import { PageObserver } from "../observer";
import type { PageObserverConfig } from "../observer";
import { groupCandidates } from "../grouper";
import type { ScoredElement } from "../grouper";

export type CandidateCallback = (candidate: AdCandidate, element: Element) => void;

// Elements that render nothing can never be an advertisement, whatever they
// score. They were reaching the scorer and inheriting a neighbouring ad's
// disclosure: 17 of the corpus's 83 false positives were <script> tags sitting
// beside a fixed-position promo.
const NON_RENDERED_TAGS: ReadonlySet<string> = new Set([
  "SCRIPT",
  "STYLE",
  "TEMPLATE",
  "LINK",
  "META",
  "NOSCRIPT",
  "TITLE",
  "BASE",
  "HEAD",
]);

// Produces a stable string that identifies an ad element by its observable
// content. Stable across re-observations of unchanged elements; changes when
// the element's text or identity changes.
function elementFingerprint(el: Element): string {
  const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 200);
  return contentHash(`${el.tagName}|${el.id}|${text}`);
}

export class CandidateDetector {
  private readonly config: AegisExtractionConfig;
  private readonly observer: PageObserver;
  private candidateCb: CandidateCallback | null = null;
  private emittedCount = 0;
  // Persists across start()/stop() cycles so re-observing an unchanged page
  // produces no new candidates (ticket 5.2 stability requirement).
  private readonly seenHashes = new Set<string>();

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
    // seenHashes intentionally not cleared — stability across restart.
  }

  /** Clears the dedup store and the emitted-count cap. Use when the page has
   *  been replaced and a full re-scan is needed. */
  reset(): void {
    this.seenHashes.clear();
    this.emittedCount = 0;
  }

  private evaluateBatch(elements: Element[]): void {
    const { adLikelihoodThreshold, maxCandidatesPerView, deferBelowScore } =
      this.config.detection;

    const raw: ScoredElement[] = [];
    // Keeps element references alive past groupCandidates so we can compute
    // fingerprints at emission time.
    const elementByCandidate = new Map<AdCandidate, Element>();

    for (const node of elements) {
      if (this.emittedCount + raw.length >= maxCandidatesPerView) break;
      if (NON_RENDERED_TAGS.has(node.tagName)) continue;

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

      const iframeSrc = isIframe ? (node.getAttribute("src") ?? undefined) : undefined;

      const candidate: AdCandidate = {
        candidateId: newEphemeralId(),
        adLikelihood: score,
        accessMode,
        bounds: getBounds(node),
        coordinateSpace: "viewport",
        signals,
        source: {
          tagName: node.tagName.toLowerCase(),
          discoveredAtEpochMs: nowEpochMs(),
          ...(iframeSrc !== undefined && { frameOriginHint: iframeSrc }),
        },
      };

      elementByCandidate.set(candidate, node);
      raw.push({ element: node, candidate });
    }

    const grouped = groupCandidates(raw);

    for (const candidate of grouped) {
      if (this.emittedCount >= maxCandidatesPerView) break;

      const element = elementByCandidate.get(candidate)!;
      const hash = elementFingerprint(element);
      if (this.seenHashes.has(hash)) continue;

      this.seenHashes.add(hash);
      this.emittedCount++;
      this.candidateCb?.(candidate, element);
    }
  }
}
