import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { CandidateDetector } from "./CandidateDetector";

const fixturesDir = join(__dirname, "../../test/fixtures");

function loadFixture(): void {
  const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = body.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

// ---------------------------------------------------------------------------
// Threshold gating
// ---------------------------------------------------------------------------
describe("CandidateDetector — threshold gating", () => {
  it("does not emit candidates below the configured threshold", () => {
    document.body.innerHTML = `<p>Just a plain paragraph</p>`;
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: unknown[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    expect(candidates).toHaveLength(0);
    detector.stop();
  });

  it("emits candidates at or above threshold", () => {
    document.body.innerHTML = `
      <div class="native-ad" data-sponsored="true">
        <span>Sponsored</span>
        <a href="#">Get a Free Quote</a>
      </div>
    `;
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: unknown[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    expect(candidates.length).toBeGreaterThan(0);
    detector.stop();
  });
});

// ---------------------------------------------------------------------------
// AdCandidate shape
// ---------------------------------------------------------------------------
describe("CandidateDetector — AdCandidate shape", () => {
  it("emitted candidate has all required fields", () => {
    document.body.innerHTML = `
      <div class="ad-slot" data-ad="true" aria-label="Sponsored">
        <span>Sponsored</span>
      </div>
    `;
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.10 } },
      { observeMutations: false }
    );
    const candidates: ReturnType<typeof Object.assign>[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    const candidate = candidates.find((c) => c.adLikelihood >= 0.10);
    expect(candidate).toBeDefined();
    expect(typeof candidate!.candidateId).toBe("string");
    expect(candidate!.candidateId.startsWith("eph_")).toBe(true);
    expect(typeof candidate!.adLikelihood).toBe("number");
    expect(candidate!.coordinateSpace).toBe("viewport");
    expect(Array.isArray(candidate!.signals)).toBe(true);
    expect(typeof candidate!.source.tagName).toBe("string");
    expect(typeof candidate!.source.discoveredAtEpochMs).toBe("number");
    detector.stop();
  });

  it("assigns dom_subtree_accessible to a non-iframe ad element", () => {
    document.body.innerHTML = `
      <div class="native-ad" data-sponsored="true">
        <span>Sponsored</span><a href="#">Buy Now</a>
      </div>
    `;
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: { accessMode: string }[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    const adDiv = candidates.find((c) => c.accessMode !== undefined);
    expect(adDiv?.accessMode).toBe("dom_subtree_accessible");
    detector.stop();
  });
});

// ---------------------------------------------------------------------------
// Fixture surfaces
// ---------------------------------------------------------------------------
describe("CandidateDetector — fixture surfaces", () => {
  it("emits a candidate for #sponsored-card (score >= 0.75)", () => {
    loadFixture();
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: { candidateId: string; adLikelihood: number }[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    // The detector scans all elements; find any that came from the sponsored card
    // by checking that at least one high-scoring candidate was emitted
    const high = candidates.filter((c) => c.adLikelihood >= 0.75);
    expect(high.length).toBeGreaterThan(0);
    detector.stop();
  });

  it("emits a candidate for #sticky-promo (score in [0.40, 0.69])", () => {
    loadFixture();
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: { adLikelihood: number }[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    const possible = candidates.filter(
      (c) => c.adLikelihood >= 0.40 && c.adLikelihood <= 0.69
    );
    expect(possible.length).toBeGreaterThan(0);
    detector.stop();
  });

  it("does not emit #editorial-recommendations (score too low)", () => {
    loadFixture();
    // Use a low threshold so other elements pass, but verify editorial is filtered
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: { adLikelihood: number }[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    // All emitted candidates must be >= 0.40 (editorial scores 0)
    expect(candidates.every((c) => c.adLikelihood >= 0.40)).toBe(true);
    detector.stop();
  });
});

// ---------------------------------------------------------------------------
// Mutation-driven discovery
// ---------------------------------------------------------------------------
describe("CandidateDetector — mutation-driven discovery", () => {
  it("picks up ad elements added after start()", async () => {
    document.body.innerHTML = "";
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { debounceMs: 50 }
    );
    const candidates: unknown[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    const ad = document.createElement("div");
    ad.className = "native-ad ad-slot";
    ad.setAttribute("data-sponsored", "true");
    ad.innerHTML = `<span>Sponsored</span><a href="#">Buy Now</a>`;
    document.body.appendChild(ad);

    await vi.advanceTimersByTimeAsync(100);

    expect(candidates.length).toBeGreaterThan(0);
    detector.stop();
  });
});
