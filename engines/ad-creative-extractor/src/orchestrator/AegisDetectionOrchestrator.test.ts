import { describe, it, expect, vi, beforeEach } from "vitest";
import { AegisDetectionOrchestrator } from "./AegisDetectionOrchestrator";
import type { CreativeSnapshot, CreativeSnapshotConsumer, AdCandidate } from "../contracts";

function makeConsumer(): CreativeSnapshotConsumer & { snapshots: CreativeSnapshot[] } {
  const snapshots: CreativeSnapshot[] = [];
  return {
    snapshots,
    handle: vi.fn(async (snapshot: CreativeSnapshot) => {
      snapshots.push(snapshot);
    }),
  };
}

// A high-confidence sponsored card: explicit disclosure + ad attrs + CTA.
const AD_HTML = `
  <div id="ad" class="native-ad ad-slot" data-sponsored="true" aria-label="Sponsored content">
    <span class="ad-disclosure-label">Sponsored</span>
    <h3>Cut Your Cloud Bill by 40%</h3>
    <p>Join thousands of enterprises saving on cloud.</p>
    <a href="https://cloudpro.example.com/landing" class="cta-button">Get a Free Quote</a>
  </div>`;

const PLAIN_HTML = `
  <article id="story">
    <h1>Local council approves new budget</h1>
    <p>The measure passed after a lengthy debate among members.</p>
  </article>`;

describe("AegisDetectionOrchestrator", () => {
  let consumer: ReturnType<typeof makeConsumer>;

  beforeEach(() => {
    consumer = makeConsumer();
    document.body.innerHTML = "";
  });

  it("scans the page, extracts an ad, and hands a snapshot to the consumer", async () => {
    document.body.innerHTML = AD_HTML;
    const orch = new AegisDetectionOrchestrator(consumer, {}, { observerConfig: { observeMutations: false } });
    await orch.scan();
    expect(consumer.handle).toHaveBeenCalled();
    expect(consumer.snapshots.length).toBeGreaterThanOrEqual(1);
  });

  it("stores extracted snapshots retrievable via getStore()", async () => {
    document.body.innerHTML = AD_HTML;
    const orch = new AegisDetectionOrchestrator(consumer, {}, { observerConfig: { observeMutations: false } });
    await orch.scan();
    const snap = consumer.snapshots[0];
    expect(snap).toBeDefined();
    expect(orch.getStore().get(snap!.snapshotId)).toBe(snap);
  });

  it("increments candidate.emitted on the shared metrics reporter", async () => {
    document.body.innerHTML = AD_HTML;
    const orch = new AegisDetectionOrchestrator(consumer, {}, { observerConfig: { observeMutations: false } });
    await orch.scan();
    expect(orch.getMetrics().get("candidate.emitted")).toBeGreaterThanOrEqual(1);
    expect(orch.getMetrics().get("snapshot.extraction_success")).toBeGreaterThanOrEqual(1);
  });

  it("ignores a plain editorial article (no snapshot produced)", async () => {
    document.body.innerHTML = PLAIN_HTML;
    const orch = new AegisDetectionOrchestrator(consumer, {}, { observerConfig: { observeMutations: false } });
    await orch.scan();
    expect(consumer.snapshots).toHaveLength(0);
  });

  it("fires onDetected and onExtracted through an injected listener", async () => {
    document.body.innerHTML = AD_HTML;
    const detected = vi.fn();
    const extracted = vi.fn();
    const orch = new AegisDetectionOrchestrator(consumer, {}, {
      observerConfig: { observeMutations: false },
      eventListener: { onDetected: detected, onExtracted: extracted },
    });
    await orch.scan();
    expect(detected).toHaveBeenCalled();
    expect(extracted).toHaveBeenCalled();
  });

  it("a second scan of the same page emits no new candidates (dedup stability)", async () => {
    document.body.innerHTML = AD_HTML;
    const orch = new AegisDetectionOrchestrator(consumer, {}, { observerConfig: { observeMutations: false } });
    await orch.scan();
    const firstCount = consumer.snapshots.length;
    await orch.scan();
    expect(consumer.snapshots.length).toBe(firstCount);
  });
});
