import { describe, it, expect, beforeEach, beforeAll, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractFeatures } from "../../src/features";
import { scoreWithBreakdown } from "../../src/scoring";
import { extract } from "../../src/extraction";
import { AegisDetectionOrchestrator } from "../../src/orchestrator";
import { nowEpochMs } from "../../src/util";
import { getBounds } from "../../src/features/geometry";
import type {
  AccessMode,
  AdCandidate,
  CreativeSnapshot,
  CreativeSnapshotConsumer,
  SnapshotType,
} from "../../src/contracts";

const fixturesDir = join(__dirname);
const pageHtml = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");

// The real cross-origin iframe src — restored after innerHTML insertion so the
// cross_origin_iframe signal scores. (innerHTML insertion uses about:blank to
// keep happy-dom from issuing a real network request.)
const SIDEBAR_SRC =
  "https://ads.doubleclick.example.com/slot?sz=300x250&pos=sidebar&ord=12345";

beforeAll(() => {
  // Restoring the real cross-origin iframe src (needed so the cross_origin_iframe
  // signal scores) would otherwise make happy-dom issue a real network request.
  // Disable iframe page loading so the src is readable but never fetched.
  const w = window as unknown as {
    happyDOM?: { settings: { disableIframePageLoading?: boolean } };
  };
  if (w.happyDOM?.settings) {
    w.happyDOM.settings.disableIframePageLoading = true;
  }
});

function mountFixture(): void {
  const bodyContent = pageHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = bodyContent.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
  // Restore the real cross-origin src on the sidebar iframe so detection sees it.
  // With iframe page loading disabled, happy-dom sets the attribute and then
  // throws NotSupportedError instead of fetching — swallow it; the value lands.
  try {
    document.getElementById("sidebar-iframe")?.setAttribute("src", SIDEBAR_SRC);
  } catch {
    /* iframe page loading disabled — attribute is set, no fetch issued */
  }
}

// Mirrors how CandidateDetector evaluates a single element: score it, then
// derive the access mode the same way the detector does.
function evaluateSurface(el: Element): { score: number; accessMode: AccessMode; snapshotType: SnapshotType } {
  const features = extractFeatures(el);
  const { score, signals } = scoreWithBreakdown(features);
  const crossOrigin = (features["cross_origin_iframe"] ?? 0) > 0;
  const isIframe = el.tagName === "IFRAME";
  const accessMode: AccessMode =
    isIframe && crossOrigin ? "cross_origin_iframe_metadata_only" : "dom_subtree_accessible";

  const iframeSrc = isIframe ? (el.getAttribute("src") ?? undefined) : undefined;
  const candidate: AdCandidate = {
    candidateId: "acc-test",
    adLikelihood: score,
    accessMode,
    bounds: getBounds(el),
    coordinateSpace: "viewport",
    signals,
    source: {
      tagName: el.tagName.toLowerCase(),
      discoveredAtEpochMs: nowEpochMs(),
      ...(iframeSrc !== undefined && { frameOriginHint: iframeSrc }),
    },
  };
  const snapshot = extract(candidate, el);
  return { score, accessMode, snapshotType: snapshot.snapshotType };
}

function makeConsumer(): CreativeSnapshotConsumer & { snapshots: CreativeSnapshot[] } {
  const snapshots: CreativeSnapshot[] = [];
  return {
    snapshots,
    handle: vi.fn(async (s: CreativeSnapshot) => {
      snapshots.push(s);
    }),
  };
}

describe("golden fixture acceptance — per-surface scoring", () => {
  beforeEach(mountFixture);

  it("sidebar iframe scores in the high-confidence band as a cross-origin iframe region", () => {
    const r = evaluateSurface(document.getElementById("sidebar-iframe")!);
    expect(r.score).toBeGreaterThanOrEqual(0.90);
    expect(r.score).toBeLessThanOrEqual(1.0);
    expect(r.accessMode).toBe("cross_origin_iframe_metadata_only");
    expect(r.snapshotType).toBe("iframe_region");
  });

  it("sponsored card is a confident extract as a dom subtree", () => {
    // Decision-level assertion: extracts even at the high-precision threshold
    // (0.70). Its honest signals — disclosure + ad tokens + CTA — sum to ~0.80;
    // the exact band is a calibration concern, not a pipeline-correctness one.
    const r = evaluateSurface(document.getElementById("sponsored-card")!);
    expect(r.score).toBeGreaterThanOrEqual(0.70);
    expect(r.accessMode).toBe("dom_subtree_accessible");
    expect(r.snapshotType).toBe("dom_text_and_image");
  });

  it("sticky promo scores in the likely band", () => {
    // 12.4: promotional_language lifted this from 0.45 to 0.70.
    const r = evaluateSurface(document.getElementById("sticky-promo")!);
    expect(r.score).toBeGreaterThanOrEqual(0.70);
    expect(r.score).toBeLessThanOrEqual(0.89);
    expect(r.accessMode).toBe("dom_subtree_accessible");
  });

  it("editorial recommendations score in the unlikely band (ignored)", () => {
    const r = evaluateSurface(document.getElementById("editorial-recommendations")!);
    expect(r.score).toBeGreaterThanOrEqual(0.0);
    expect(r.score).toBeLessThanOrEqual(0.39);
  });
});

describe("golden fixture acceptance — end-to-end orchestrator", () => {
  beforeEach(mountFixture);

  it("broad-recall (threshold 0.40) extracts the 3 ad surfaces and ignores editorial", async () => {
    const consumer = makeConsumer();
    const orch = new AegisDetectionOrchestrator(
      consumer,
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observerConfig: { observeMutations: false } }
    );
    await orch.scan();

    const types = consumer.snapshots.map((s) => s.snapshotType).sort();
    expect(types).toEqual(["dom_text_and_image", "dom_text_and_image", "iframe_region"]);
  });

  it("high-precision (threshold 0.70) extracts the 3 surfaces at or above the band", async () => {
    const consumer = makeConsumer();
    const orch = new AegisDetectionOrchestrator(
      consumer,
      { detection: { adLikelihoodThreshold: 0.70 } },
      { observerConfig: { observeMutations: false } }
    );
    await orch.scan();

    // sticky-promo joined this set in 12.4: promotional_language lifted it from
    // 0.45 to 0.70, so high-precision now also sees the sticky banner.
    const types = consumer.snapshots.map((s) => s.snapshotType).sort();
    expect(types).toEqual([
      "dom_text_and_image",
      "dom_text_and_image",
      "iframe_region",
    ]);
  });

  it("editorial recommendations never produce a snapshot at any sane threshold", async () => {
    const consumer = makeConsumer();
    const orch = new AegisDetectionOrchestrator(
      consumer,
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observerConfig: { observeMutations: false } }
    );
    await orch.scan();
    // Editorial bounds are zeroed in happy-dom; assert by absence of a 4th snapshot.
    expect(consumer.snapshots.length).toBe(3);
  });
});
