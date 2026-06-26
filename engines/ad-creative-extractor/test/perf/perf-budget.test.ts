import { describe, it, expect, beforeEach, vi } from "vitest";
import { AegisDetectionOrchestrator } from "../../src/orchestrator";
import type { CreativeSnapshot, CreativeSnapshotConsumer, AdCandidate } from "../../src/contracts";

// --- Performance budgets ---------------------------------------------------
// These guard against a regression introducing unbounded or pathological work
// during a scan. They are intentionally generous (well above observed local
// runtime, typically <30ms for the busy page) so they hold on slow CI without
// being flaky, while still catching an order-of-magnitude blowup.
const BUSY_PAGE_BUDGET_MS = 300; // ~100 ad/noise nodes, one full scan
const LARGE_PAGE_BUDGET_MS = 600; // ~250 nodes, one full scan

function adDiv(i: number): string {
  return (
    `<div class="ad-slot" data-sponsored="true" aria-label="Sponsored">` +
    `<span class="ad-disclosure-label">Sponsored</span>` +
    `<h3>Deal number ${i} — save big today</h3>` +
    `<a href="https://shop.example.com/p/${i}" class="cta-button">Buy now</a>` +
    `</div>`
  );
}

function noiseDiv(i: number): string {
  return (
    `<article><h2>Story ${i}</h2>` +
    `<p>Routine editorial paragraph number ${i} with ordinary prose and no promotional intent whatsoever.</p>` +
    `</article>`
  );
}

function buildPage(adCount: number, noiseCount: number): void {
  const parts: string[] = [];
  for (let i = 0; i < noiseCount; i++) {
    parts.push(noiseDiv(i));
    if (i % 5 === 0 && adCount > 0) {
      parts.push(adDiv(i));
      adCount--;
    }
  }
  while (adCount > 0) parts.push(adDiv(adCount--));
  document.body.innerHTML = parts.join("");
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

async function timedScan(orch: AegisDetectionOrchestrator): Promise<number> {
  const start = performance.now();
  await orch.scan();
  return performance.now() - start;
}

describe("performance budget", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("scans a busy ~100-node page within budget and extracts the ads", async () => {
    buildPage(20, 80);
    const consumer = makeConsumer();
    const orch = new AegisDetectionOrchestrator(
      consumer,
      {},
      { observerConfig: { observeMutations: false } }
    );

    const elapsed = await timedScan(orch);

    expect(consumer.snapshots.length).toBeGreaterThan(0);
    expect(elapsed).toBeLessThan(BUSY_PAGE_BUDGET_MS);
  });

  it("scans a large ~250-node page within budget", async () => {
    buildPage(30, 220);
    const consumer = makeConsumer();
    const orch = new AegisDetectionOrchestrator(
      consumer,
      {},
      { observerConfig: { observeMutations: false } }
    );

    const elapsed = await timedScan(orch);

    expect(elapsed).toBeLessThan(LARGE_PAGE_BUDGET_MS);
  });

  it("backpressure cap bounds extraction work under an ad flood", async () => {
    // 60 ad surfaces, hard cap of 10 — the detector must stop emitting at the cap
    // rather than processing every node.
    buildPage(60, 10);
    const consumer = makeConsumer();
    const orch = new AegisDetectionOrchestrator(
      consumer,
      { detection: { adLikelihoodThreshold: 0.40, maxCandidatesPerView: 10 } },
      { observerConfig: { observeMutations: false } }
    );

    await orch.scan();

    expect(consumer.snapshots.length).toBeLessThanOrEqual(10);
    expect(orch.getMetrics().get("candidate.emitted")).toBeLessThanOrEqual(10);
  });

  it("a re-scan of an unchanged page does no extraction work (dedup stability)", async () => {
    buildPage(15, 40);
    const consumer = makeConsumer();
    const orch = new AegisDetectionOrchestrator(
      consumer,
      {},
      { observerConfig: { observeMutations: false } }
    );

    await orch.scan();
    const afterFirst = consumer.snapshots.length;
    expect(afterFirst).toBeGreaterThan(0);

    await orch.scan();
    expect(consumer.snapshots.length).toBe(afterFirst);
  });
});
