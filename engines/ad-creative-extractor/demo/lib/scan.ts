/**
 * Shared scan core: load a saved page, run the real AegisDetectionOrchestrator
 * over it, and return a structured result. Consumed by both the single-page
 * scanner (`scan-page.ts`) and the suite runner (`scan-all.ts`).
 */
import { loadPage } from "./load-page";

type AnySnapshot = { snapshotType: string; domText?: string; accessibleText?: string; linkUrls?: string[]; imageRefs?: string[]; extractionNotes: string[] };
type AnySignal = { name: string; value: number; weight: number; contribution: number; explanation: string };
type AnyCandidate = { adLikelihood: number; accessMode: string; signals: AnySignal[]; source: { tagName?: string; frameOriginHint?: string } };

export interface ScanDetection {
  index: number;
  score: number;
  accessMode: string;
  snapshotType: string;
  tag: string | null;
  frameOrigin: string | null;
  signals: { name: string; value: number; weight: number; contribution: number }[];
  domText: string | null;
  accessibleText: string | null;
  linkUrls: string[];
  imageRefs: string[];
  extractionNotes: string[];
}

export interface ScanResult {
  /** Display path for reports (relative to cwd or repo). */
  source: string;
  format: "mhtml" | "html";
  sourceUrl: string;
  threshold: number;
  scannedNodes: number;
  scanMs: number;
  counters: { emitted: number; belowThreshold: number; extracted: number };
  detections: ScanDetection[];
}

export async function scanFile(
  path: string,
  threshold: number,
  displayPath: string = path
): Promise<ScanResult> {
  const { window, sourceUrl, format } = loadPage(path);

  // The engine reads these off the global scope; re-wire them for each page so a
  // suite run scans each page against its own DOM. Scans must stay sequential.
  Object.assign(globalThis, {
    window,
    document: window.document,
    getComputedStyle: window.getComputedStyle.bind(window),
    MutationObserver: window.MutationObserver,
    Node: window.Node,
    Element: window.Element,
  });

  const { AegisDetectionOrchestrator } = await import("../../src/orchestrator");

  const found: { snapshot: AnySnapshot; candidate: AnyCandidate }[] = [];
  const consumer = {
    handle: async (snapshot: AnySnapshot, candidate: AnyCandidate) => {
      found.push({ snapshot, candidate });
    },
  };

  const scannedNodes = window.document.body.querySelectorAll("*").length;
  const start = performance.now();
  const orch = new AegisDetectionOrchestrator(
    consumer as never,
    { detection: { adLikelihoodThreshold: threshold } },
    { observerConfig: { observeMutations: false } }
  );
  await orch.scan();
  const scanMs = Math.round(performance.now() - start);

  const sorted = found.sort((a, b) => b.candidate.adLikelihood - a.candidate.adLikelihood);
  const num = (key: string) => Number(orch.getMetrics().get(key) ?? 0);

  return {
    source: displayPath,
    format,
    sourceUrl,
    threshold,
    scannedNodes,
    scanMs,
    counters: {
      emitted: num("candidate.emitted"),
      belowThreshold: num("candidate.below_threshold"),
      extracted: num("snapshot.extraction_success"),
    },
    detections: sorted.map(({ snapshot, candidate }, index) => ({
      index,
      score: +candidate.adLikelihood.toFixed(4),
      accessMode: candidate.accessMode,
      snapshotType: snapshot.snapshotType,
      tag: candidate.source.tagName ?? null,
      frameOrigin: candidate.source.frameOriginHint ?? null,
      signals: candidate.signals
        .filter((s) => s.contribution !== 0)
        .map((s) => ({ name: s.name, value: s.value, weight: s.weight, contribution: s.contribution })),
      domText: snapshot.domText ?? null,
      accessibleText: snapshot.accessibleText ?? null,
      linkUrls: snapshot.linkUrls ?? [],
      imageRefs: snapshot.imageRefs ?? [],
      extractionNotes: snapshot.extractionNotes,
    })),
  };
}
