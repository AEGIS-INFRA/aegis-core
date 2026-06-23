import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { CandidateDetector } from "./CandidateDetector";
import type { AdCandidate } from "../contracts";

const fixturesDir = join(__dirname, "../../test/fixtures");

function loadFixture(): void {
  const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
  document.body.innerHTML = body.replace(
    /(<iframe[^>]*)\bsrc="[^"]*"/gi,
    '$1src="about:blank"'
  );
}

function collect(detector: CandidateDetector): AdCandidate[] {
  const out: AdCandidate[] = [];
  detector.onCandidate((c) => out.push(c));
  detector.start();
  detector.stop();
  return out;
}

describe("CandidateDetector — dedup & stability", () => {
  beforeEach(() => {
    loadFixture();
  });

  it("emits candidates on first scan", () => {
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const first = collect(detector);
    expect(first.length).toBeGreaterThanOrEqual(1);
  });

  it("emits zero candidates when the page is re-observed unchanged", () => {
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );

    const first = collect(detector);
    expect(first.length).toBeGreaterThanOrEqual(1);

    // Re-register callback (onCandidate is idempotent) and re-run on the same DOM.
    const second = collect(detector);
    expect(second).toHaveLength(0);
  });

  it("emits a new candidate only for the element whose content changed", () => {
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );

    const first = collect(detector);
    expect(first.length).toBeGreaterThanOrEqual(1);

    // Mutate one element: change its textContent so its fingerprint changes.
    const sponsoredCard = document.querySelector("#sponsored-card");
    expect(sponsoredCard).not.toBeNull();
    sponsoredCard!.textContent = "Updated sponsored content — Buy Now";

    const third = collect(detector);
    // The mutated element should appear as a new candidate.
    expect(third.length).toBeGreaterThanOrEqual(1);
    // But unchanged elements must not re-appear.
    const firstIds = new Set(first.map((c) => c.candidateId));
    for (const c of third) {
      expect(firstIds.has(c.candidateId)).toBe(false);
    }
  });

  it("reset() clears dedup state so a full re-scan fires again", () => {
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );

    const first = collect(detector);
    expect(first.length).toBeGreaterThanOrEqual(1);

    detector.reset();

    const second = collect(detector);
    // After reset, all elements are unseen again — should get the same count.
    expect(second.length).toBe(first.length);
  });

  it("candidateIds are unique across all scans (no accidental reuse)", () => {
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );

    const first = collect(detector);
    detector.reset();
    const second = collect(detector);

    const allIds = [...first, ...second].map((c) => c.candidateId);
    expect(new Set(allIds).size).toBe(allIds.length);
  });
});
