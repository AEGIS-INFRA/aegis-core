import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { groupCandidates, isAnchorCandidate, isAncestorOf } from "./CandidateGrouper";
import type { ScoredElement } from "./CandidateGrouper";
import { CandidateDetector } from "../detector/CandidateDetector";
import type { AdCandidate, CandidateSignal } from "../contracts";

const fixturesDir = join(__dirname, "../../test/fixtures");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function makeCandidate(
  id: string,
  score: number,
  signalNames: string[] = []
): AdCandidate {
  const signals: CandidateSignal[] = signalNames.map((name) => ({
    name,
    value: 1,
    weight: 0.1,
    contribution: 0.1,
    explanation: `${name} raised ad likelihood`,
  }));
  return {
    candidateId: id,
    adLikelihood: score,
    accessMode: "dom_subtree_accessible",
    bounds: { x: 0, y: 0, width: 0, height: 0 },
    coordinateSpace: "viewport",
    signals,
    source: { tagName: "div", discoveredAtEpochMs: 0 },
  };
}

function makeSE(
  id: string,
  score: number,
  element: Element,
  signalNames: string[] = []
): ScoredElement {
  return { candidate: makeCandidate(id, score, signalNames), element };
}

// ---------------------------------------------------------------------------
// isAnchorCandidate
// ---------------------------------------------------------------------------
describe("isAnchorCandidate", () => {
  it("returns true when candidate has ad_attr_tokens signal", () => {
    const c = makeCandidate("x", 0.5, ["ad_attr_tokens"]);
    expect(isAnchorCandidate(c)).toBe(true);
  });

  it("returns true when candidate has sticky_placement signal", () => {
    const c = makeCandidate("x", 0.5, ["sticky_placement"]);
    expect(isAnchorCandidate(c)).toBe(true);
  });

  it("returns true when candidate has standard_ad_dimensions signal", () => {
    const c = makeCandidate("x", 0.5, ["standard_ad_dimensions"]);
    expect(isAnchorCandidate(c)).toBe(true);
  });

  it("returns false when candidate has only explicit_disclosure_label", () => {
    const c = makeCandidate("x", 0.45, ["explicit_disclosure_label"]);
    expect(isAnchorCandidate(c)).toBe(false);
  });

  it("returns false when candidate has only cta_density", () => {
    const c = makeCandidate("x", 0.15, ["cta_density"]);
    expect(isAnchorCandidate(c)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// isAncestorOf
// ---------------------------------------------------------------------------
describe("isAncestorOf", () => {
  it("returns true for a parent-child pair", () => {
    const parent = document.createElement("div");
    const child = document.createElement("span");
    parent.appendChild(child);
    expect(isAncestorOf(parent, child)).toBe(true);
  });

  it("returns true for a grandparent-grandchild pair", () => {
    const gp = document.createElement("div");
    const p = document.createElement("div");
    const c = document.createElement("span");
    gp.appendChild(p);
    p.appendChild(c);
    expect(isAncestorOf(gp, c)).toBe(true);
  });

  it("returns false for siblings", () => {
    const parent = document.createElement("div");
    const a = document.createElement("span");
    const b = document.createElement("span");
    parent.appendChild(a);
    parent.appendChild(b);
    expect(isAncestorOf(a, b)).toBe(false);
  });

  it("returns false when ancestor and descendant are the same element", () => {
    const el = document.createElement("div");
    expect(isAncestorOf(el, el)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// groupCandidates
// ---------------------------------------------------------------------------
describe("groupCandidates", () => {
  it("returns empty array for empty input", () => {
    expect(groupCandidates([])).toHaveLength(0);
  });

  it("returns a single candidate unchanged when input has one element", () => {
    const el = document.createElement("div");
    const result = groupCandidates([makeSE("a", 0.8, el, ["ad_attr_tokens"])]);
    expect(result).toHaveLength(1);
    expect(result[0]!.candidateId).toBe("a");
  });

  it("merges an anchor child with an anchor parent — keeps higher score", () => {
    // parent (0.45) → child (0.80): child should be the representative
    const parent = document.createElement("div");
    const child = document.createElement("span");
    parent.appendChild(child);

    const result = groupCandidates([
      makeSE("parent", 0.45, parent, ["ad_attr_tokens"]),
      makeSE("child", 0.80, child, ["ad_attr_tokens"]),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]!.candidateId).toBe("child");
  });

  it("discards a text-only ancestor when its descendant is an anchor", () => {
    const outer = document.createElement("div");    // text-only
    const inner = document.createElement("section"); // anchor
    outer.appendChild(inner);

    const result = groupCandidates([
      makeSE("outer", 0.45, outer, ["explicit_disclosure_label"]),
      makeSE("inner", 0.70, inner, ["ad_attr_tokens"]),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]!.candidateId).toBe("inner");
  });

  it("keeps text-only candidates that have no anchor descendant", () => {
    const el = document.createElement("div");

    const result = groupCandidates([
      makeSE("textonly", 0.45, el, ["explicit_disclosure_label"]),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]!.candidateId).toBe("textonly");
  });

  it("keeps distinct anchors in separate branches as separate groups", () => {
    const container = document.createElement("div");
    const branchA = document.createElement("div");
    const branchB = document.createElement("div");
    container.appendChild(branchA);
    container.appendChild(branchB);

    const result = groupCandidates([
      makeSE("a", 0.75, branchA, ["ad_attr_tokens"]),
      makeSE("b", 0.65, branchB, ["sticky_placement"]),
    ]);

    expect(result).toHaveLength(2);
    const ids = result.map((c) => c.candidateId).sort();
    expect(ids).toEqual(["a", "b"]);
  });

  it("handles three-level ancestry — keeps deepest high-score anchor", () => {
    const gp = document.createElement("div");
    const p  = document.createElement("div");
    const c  = document.createElement("div");
    gp.appendChild(p);
    p.appendChild(c);

    const result = groupCandidates([
      makeSE("gp", 0.45, gp, ["ad_attr_tokens"]),
      makeSE("p",  0.60, p,  ["ad_attr_tokens"]),
      makeSE("c",  0.80, c,  ["ad_attr_tokens"]),
    ]);

    expect(result).toHaveLength(1);
    expect(result[0]!.candidateId).toBe("c");
  });
});

// ---------------------------------------------------------------------------
// Fixture integration — grouping via CandidateDetector
// ---------------------------------------------------------------------------
describe("grouping via CandidateDetector — fixture", () => {
  beforeEach(() => {
    const html = readFileSync(join(fixturesDir, "news-page.html"), "utf-8");
    const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
    document.body.innerHTML = body.replace(
      /(<iframe[^>]*)\bsrc="[^"]*"/gi,
      '$1src="about:blank"'
    );
  });

  it("emits fewer candidates than scoreable elements (grouping reduces duplicates)", () => {
    // With a low threshold, many elements score above 0.40 due to ancestor
    // text propagation. Grouping should collapse them significantly.
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: unknown[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();
    detector.stop();

    // Grouping should produce fewer candidates than the raw scoreable elements.
    // In happy-dom we expect 3 anchor groups: sponsored-card, sidebar-iframe,
    // sticky-promo. The 4th (editorial-recommendations) requires a real browser.
    expect(candidates.length).toBeGreaterThanOrEqual(1);
    expect(candidates.length).toBeLessThanOrEqual(4);
  });

  it("all emitted candidates have distinct candidateIds (no duplicates)", () => {
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: AdCandidate[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();
    detector.stop();

    const ids = candidates.map((c) => c.candidateId);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("no emitted candidate has adLikelihood below the threshold", () => {
    const detector = new CandidateDetector(
      { detection: { adLikelihoodThreshold: 0.40 } },
      { observeMutations: false }
    );
    const candidates: AdCandidate[] = [];
    detector.onCandidate((c) => candidates.push(c));
    detector.start();
    detector.stop();

    for (const c of candidates) {
      expect(c.adLikelihood).toBeGreaterThanOrEqual(0.40);
    }
  });
});
