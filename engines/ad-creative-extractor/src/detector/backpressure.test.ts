import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CandidateDetector } from "./CandidateDetector";

beforeEach(() => {
  document.body.innerHTML = "";
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

// ---------------------------------------------------------------------------
// maxCandidatesPerView cap
// ---------------------------------------------------------------------------
describe("backpressure — maxCandidatesPerView", () => {
  it("200-node flood stays within the configured cap", () => {
    const CAP = 30;
    const detector = new CandidateDetector(
      {
        detection: {
          adLikelihoodThreshold: 0.10,
          maxCandidatesPerView: CAP,
          deferBelowScore: 0.10,
        },
      },
      { observeMutations: false }
    );

    // Flood the DOM with 200 high-scoring ad elements
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 200; i++) {
      const el = document.createElement("div");
      el.className = "native-ad ad-slot";
      el.setAttribute("data-sponsored", "true");
      el.setAttribute("aria-label", "Sponsored");
      el.innerHTML = `<span>Sponsored</span>`;
      fragment.appendChild(el);
    }
    document.body.appendChild(fragment);

    const candidates: unknown[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();

    expect(candidates.length).toBeLessThanOrEqual(CAP);
    detector.stop();
  });

  it("emits no candidates once the cap is reached", () => {
    const CAP = 5;
    const detector = new CandidateDetector(
      {
        detection: {
          adLikelihoodThreshold: 0.10,
          maxCandidatesPerView: CAP,
          deferBelowScore: 0.10,
        },
      },
      { observeMutations: false }
    );

    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 20; i++) {
      const el = document.createElement("div");
      el.className = "ad-slot";
      el.setAttribute("aria-label", "Sponsored");
      el.innerHTML = `<span>Sponsored</span>`;
      fragment.appendChild(el);
    }
    document.body.appendChild(fragment);

    let count = 0;
    detector.onCandidate(() => count++);
    detector.start();

    expect(count).toBeLessThanOrEqual(CAP);
    detector.stop();
  });

  it("resets the cap after stop() + start()", () => {
    const CAP = 3;
    const detector = new CandidateDetector(
      {
        detection: {
          adLikelihoodThreshold: 0.10,
          maxCandidatesPerView: CAP,
          deferBelowScore: 0.10,
        },
      },
      { observeMutations: false }
    );

    // Each call uses a unique offset so the second batch has different content
    // than the first (simulating a real page that replaces one set of ads with
    // a fresh set). Without distinct content, dedup would block the second batch.
    let adOffset = 0;
    const makeAds = (n: number) => {
      document.body.innerHTML = "";
      const fragment = document.createDocumentFragment();
      for (let i = 0; i < n; i++) {
        const el = document.createElement("div");
        el.className = "native-ad";
        el.setAttribute("aria-label", "Sponsored");
        el.innerHTML = `<span>Ad creative ${adOffset + i}</span>`;
        fragment.appendChild(el);
      }
      adOffset += n;
      document.body.appendChild(fragment);
    };

    // First session
    makeAds(10);
    const first: unknown[] = [];
    detector.onCandidate((c) => first.push(c));
    detector.start();
    detector.stop();

    // Second session — cap resets; page has replaced ads with new distinct creatives
    makeAds(10);
    const second: unknown[] = [];
    detector.onCandidate((c) => second.push(c));
    detector.start();
    detector.stop();

    expect(first.length).toBeLessThanOrEqual(CAP);
    expect(second.length).toBeLessThanOrEqual(CAP);
    // Both sessions should each have emitted up to the cap independently
    expect(second.length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// Low-confidence deferral under load
// ---------------------------------------------------------------------------
describe("backpressure — low-confidence deferral", () => {
  it("skips low-confidence candidates once half the cap is consumed", () => {
    const CAP = 10;
    const HIGH_SCORE_THRESHOLD = 0.60;

    const detector = new CandidateDetector(
      {
        detection: {
          adLikelihoodThreshold: 0.10,
          maxCandidatesPerView: CAP,
          deferBelowScore: HIGH_SCORE_THRESHOLD,
        },
      },
      { observeMutations: false }
    );

    // Build 6 high-scoring elements to fill half the cap, then 20 low-scoring ones
    const fragment = document.createDocumentFragment();

    // High-confidence: explicit disclosure + ad attrs → scores ~0.65+
    for (let i = 0; i < 6; i++) {
      const el = document.createElement("div");
      el.className = "native-ad ad-slot";
      el.setAttribute("data-sponsored", "true");
      el.setAttribute("aria-label", "Sponsored");
      el.innerHTML = `<span>Sponsored</span>`;
      fragment.appendChild(el);
    }

    // Low-confidence: only ad class → scores ~0.20 (above 0.10 threshold, below 0.60 defer)
    for (let i = 0; i < 20; i++) {
      const el = document.createElement("div");
      el.className = "ad-slot";
      fragment.appendChild(el);
    }

    document.body.appendChild(fragment);

    const scores: number[] = [];
    detector.onCandidate((c) => scores.push(c.adLikelihood));
    detector.start();

    // All candidates emitted after load kicks in (half-cap = 5) must score >= deferBelowScore
    const afterLoad = scores.slice(Math.floor(CAP / 2));
    for (const s of afterLoad) {
      expect(s).toBeGreaterThanOrEqual(HIGH_SCORE_THRESHOLD);
    }
    detector.stop();
  });
});
