import { describe, it, expect, vi } from "vitest";
import { CreativeDetectionPipeline } from "../pipeline/CreativeDetectionPipeline";
import { MetricsReporter } from "../metrics/MetricsReporter";
import type { AdCandidate, CreativeSnapshot, CreativeSnapshotConsumer } from "../contracts";
import type { DetectedEvent, ExtractedEvent, CreativeEventListener } from "./CreativeEvents";

const ALLOWED_DETECTED_KEYS: ReadonlySet<string> = new Set(["adLikelihood", "accessMode", "placement"]);
const ALLOWED_EXTRACTED_KEYS: ReadonlySet<string> = new Set(["snapshotType", "hasText", "hasImage", "extractionNotes"]);

function makeConsumer(): CreativeSnapshotConsumer {
  return { handle: vi.fn(async (_s: CreativeSnapshot) => {}) };
}

function makeCandidate(): AdCandidate {
  return {
    candidateId: "evt-test",
    adLikelihood: 0.91,
    accessMode: "dom_subtree_accessible",
    bounds: { x: 10, y: 20, width: 300, height: 250 },
    coordinateSpace: "viewport",
    signals: [],
    source: { tagName: "div", discoveredAtEpochMs: 0 },
  };
}

async function runPipeline(): Promise<{ detected: DetectedEvent[]; extracted: ExtractedEvent[] }> {
  const detected: DetectedEvent[] = [];
  const extracted: ExtractedEvent[] = [];
  const listener: CreativeEventListener = {
    onDetected: (e) => detected.push(e),
    onExtracted: (e) => extracted.push(e),
  };

  const el = document.createElement("div");
  el.innerHTML = '<p>Sponsored: get 20% off</p><a href="https://example.com">Shop now</a><img src="/ad.png">';

  const pipeline = new CreativeDetectionPipeline(makeConsumer(), {}, new MetricsReporter(), undefined, undefined, listener);
  await pipeline.process(makeCandidate(), el);
  return { detected, extracted };
}

describe("CreativeEvents — no raw content in any event payload", () => {
  it("DetectedEvent contains only the three allowed keys", async () => {
    const { detected } = await runPipeline();
    expect(detected).toHaveLength(1);
    const keys = Object.keys(detected[0]!);
    const unknown = keys.filter((k) => !ALLOWED_DETECTED_KEYS.has(k));
    expect(unknown).toEqual([]);
  });

  it("DetectedEvent placement matches candidate bounds", async () => {
    const { detected } = await runPipeline();
    expect(detected[0]?.placement).toEqual({ x: 10, y: 20, width: 300, height: 250 });
  });

  it("ExtractedEvent contains only the four allowed keys", async () => {
    const { extracted } = await runPipeline();
    expect(extracted).toHaveLength(1);
    const keys = Object.keys(extracted[0]!);
    const unknown = keys.filter((k) => !ALLOWED_EXTRACTED_KEYS.has(k));
    expect(unknown).toEqual([]);
  });

  it("ExtractedEvent hasText and hasImage are booleans, not raw content", async () => {
    const { extracted } = await runPipeline();
    expect(typeof extracted[0]?.hasText).toBe("boolean");
    expect(typeof extracted[0]?.hasImage).toBe("boolean");
  });

  it("ExtractedEvent carries no domText, linkUrls, or imageRefs fields", async () => {
    const { extracted } = await runPipeline();
    const e = extracted[0] as unknown as Record<string, unknown>;
    expect(e["domText"]).toBeUndefined();
    expect(e["linkUrls"]).toBeUndefined();
    expect(e["imageRefs"]).toBeUndefined();
  });

  it("DetectedEvent carries no domText, snapshot content, or raw signals", async () => {
    const { detected } = await runPipeline();
    const e = detected[0] as unknown as Record<string, unknown>;
    expect(e["domText"]).toBeUndefined();
    expect(e["signals"]).toBeUndefined();
    expect(e["extractionNotes"]).toBeUndefined();
  });
});
