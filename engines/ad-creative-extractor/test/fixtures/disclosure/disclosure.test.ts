/**
 * Disclosure-proximity fixtures (group G).
 *
 * These pin one specific defect, found by running the corpus scan: of the 83
 * spurious detections across 300 pages, **all 83** fire `explicit_disclosure_label`
 * without carrying any disclosure themselves, and **all 83** are adjacent to a
 * real promotional element. Zero have the keyword in their own text or aria-label.
 *
 * The mechanism is `checkNearbyDisclosure` in src/features/disclosure.ts. It reads
 * the previous and next sibling and fires if their text contains a disclosure
 * keyword, guarded by `isLabelLike` (text <= 80 chars). The intent is to catch a
 * small `<span>Sponsored</span>` label next to an ad. But a *compact ad* also has
 * under 80 characters of text, and is then indistinguishable from a label — so the
 * ad's innocent neighbour inherits +0.45, which clears the 0.40 threshold alone.
 *
 * Same convention as test/fixtures/access-modes/: `expected` is measured from the
 * current implementation so the suite is green; `target` records intended
 * behaviour, and a `documents gap:` test asserts the divergence still exists so
 * fixing the defect fails the test and forces the expectation to be updated.
 *
 * The G5/G6 pair is the load-bearing evidence: structurally identical fixtures
 * differing by one character of sibling text score 0.45 and 0.00.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractFeatures } from "../../../src/features";
import { scoreWithBreakdown } from "../../../src/scoring";
import { extractDisclosureFeatures } from "../../../src/features/disclosure";
import { resolveConfig } from "../../../src/config";

interface DisclosureFlags {
  own: boolean;
  aria: boolean;
  nearby: boolean;
}

interface Expectation {
  score: number;
  detected: boolean;
  firedSignals: string[];
  disclosure: DisclosureFlags;
}

interface DisclosureCase {
  caseId: string;
  file: string;
  surfaceId: string;
  description: string;
  expected: Expectation;
  target: { detected?: boolean; gap: string } | null;
}

const dir = join(__dirname);
const cases = JSON.parse(
  readFileSync(join(dir, "expected.json"), "utf-8")
) as DisclosureCase[];

const THRESHOLD = resolveConfig().detection.adLikelihoodThreshold;

function mount(file: string): void {
  const html = readFileSync(join(dir, file), "utf-8");
  document.body.innerHTML =
    html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";
}

function observe(el: Element): Expectation {
  const features = extractFeatures(el);
  const { score } = scoreWithBreakdown(features);
  const d = extractDisclosureFeatures(el);
  return {
    score: Number(score.toFixed(2)),
    detected: score >= THRESHOLD,
    firedSignals: Object.entries(features)
      .filter(([, v]) => (v as number) > 0)
      .map(([k]) => k),
    disclosure: {
      own: d.explicitDisclosure,
      aria: d.accessibilityLabel,
      nearby: d.nearbyDisclosure,
    },
  };
}

describe("disclosure fixtures — manifest integrity", () => {
  it("declares 8 cases with unique ids", () => {
    expect(cases).toHaveLength(8);
    expect(new Set(cases.map((c) => c.caseId)).size).toBe(8);
  });

  it("every target documents its gap", () => {
    for (const c of cases) {
      if (c.target) expect(c.target.gap.length).toBeGreaterThan(40);
    }
  });

  it("uses the configured threshold rather than a hardcoded 0.40", () => {
    expect(THRESHOLD).toBeGreaterThan(0);
    expect(THRESHOLD).toBeLessThanOrEqual(1);
  });
});

describe.each(cases)("$caseId — $description", (c) => {
  let observed: Expectation;

  beforeAll(() => {
    mount(c.file);
    const el = document.getElementById(c.surfaceId);
    expect(el, `missing #${c.surfaceId} in ${c.file}`).not.toBeNull();
    observed = observe(el as Element);
  });

  it("scores as expected", () => {
    expect(observed.score).toBe(c.expected.score);
  });

  it("crosses the threshold as expected", () => {
    expect(observed.detected).toBe(c.expected.detected);
  });

  it("fires exactly the expected signals", () => {
    expect(observed.firedSignals.sort()).toEqual(
      [...c.expected.firedSignals].sort()
    );
  });

  it("attributes the disclosure to the expected source", () => {
    expect(observed.disclosure).toEqual(c.expected.disclosure);
  });

  if (c.target) {
    it(`documents gap: ${c.target.gap.slice(0, 70)}...`, () => {
      if (c.target?.detected !== undefined) {
        expect(observed.detected).not.toBe(c.target.detected);
      }
    });
  }
});

describe("G5/G6 — the 80-character guard is the sole discriminator", () => {
  it("identical structure, one character of sibling text apart, scores 0.45 vs 0.00", () => {
    mount("disc-boundary-79.html");
    const at79 = observe(document.getElementById("neighbour-79") as Element);

    mount("disc-boundary-81.html");
    const at81 = observe(document.getElementById("neighbour-81") as Element);

    expect(at79.score).toBe(0.45);
    expect(at81.score).toBe(0);
    expect(at79.disclosure.nearby).toBe(true);
    expect(at81.disclosure.nearby).toBe(false);
    // Neither element carries a disclosure of its own — the entire difference
    // comes from the length of a neighbour's text.
    expect(at79.disclosure.own).toBe(false);
    expect(at81.disclosure.own).toBe(false);
  });
});

describe("G7 — the parent aria-label path has no length guard", () => {
  it("every child of a disclosed container inherits the score", () => {
    mount("disc-parent-aria.html");
    for (const id of ["child-a", "child-b"]) {
      const o = observe(document.getElementById(id) as Element);
      expect(o.disclosure.nearby, `${id} should inherit`).toBe(true);
      expect(o.detected, `${id} should cross the threshold`).toBe(true);
    }
  });
});

describe("false positives are not removed by grouping", () => {
  it("the flanked feed post is a sibling of the promo, not an ancestor or descendant", () => {
    mount("disc-feed-flanked.html");
    const post = document.getElementById("flanked-post") as Element;
    const promos = Array.from(document.querySelectorAll("[data-ad-unit]"));
    expect(promos.length).toBeGreaterThan(0);
    for (const promo of promos) {
      expect(post.contains(promo), "post must not contain the promo").toBe(false);
      expect(promo.contains(post), "promo must not contain the post").toBe(false);
    }
    // The grouper merges only on DOM lineage, so a sibling false positive
    // survives grouping and reaches the consumer.
  });
});
