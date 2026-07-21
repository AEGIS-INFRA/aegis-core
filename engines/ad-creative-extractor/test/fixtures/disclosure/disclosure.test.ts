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
 * **Ticket 12.0 fixed this.** These fixtures have therefore changed role: they no
 * longer document an open gap, they defend the fix. Each record carries a
 * `before12_0` field describing what it used to do, so the regression they guard
 * against stays legible. G1, G2, G7 and G8 all scored 0.45 before; they now score
 * 0.00. G3 — the case the rule exists for — still fires at 0.65 and must keep
 * doing so.
 *
 * The discriminator is structural, taken from the corpus rather than invented:
 * the 83 guilty siblings were block containers with 2-4 child elements and, in
 * 83 cases out of 83, a call to action. The 575 genuine labels were childless
 * <span>s of 2-17 characters with no interactive descendant. An advertisement,
 * however compact, offers the user somewhere to go; a label does not.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { extractFeatures } from "../../../src/features";
import { scoreWithBreakdown } from "../../../src/scoring";
import { extractDisclosureFeatures } from "../../../src/features/disclosure";
import { resolveConfig } from "../../../src/config";
import { CandidateDetector } from "../../../src/detector/CandidateDetector";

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
  before12_0: string;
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

  it("every case records what it did before 12.0", () => {
    for (const c of cases) {
      expect(c.before12_0.length).toBeGreaterThan(40);
    }
  });

  it("no case still documents an open gap", () => {
    // 12.0 closed all of them. A non-null target here means a regression was
    // recorded but never fixed.
    for (const c of cases) expect(c.target).toBeNull();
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

describe("G5/G6 — length remains a necessary but no longer sufficient condition", () => {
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

describe("G7 — a multi-child container does not pass its aria-label down", () => {
  it("no child of the labelled section inherits", () => {
    mount("disc-parent-aria.html");
    for (const id of ["child-a", "child-b"]) {
      const o = observe(document.getElementById(id) as Element);
      expect(o.disclosure.nearby, `${id} must not inherit`).toBe(false);
      expect(o.detected, `${id} must not be detected`).toBe(false);
    }
  });

  it("a single-element wrapper still passes its aria-label down", () => {
    // The pattern worth preserving: <div aria-label="Sponsored"><iframe/></div>.
    document.body.innerHTML =
      '<div aria-label="Sponsored content"><iframe id="only-child"></iframe></div>';
    const o = observe(document.getElementById("only-child") as Element);
    expect(o.disclosure.nearby).toBe(true);
  });
});

describe("non-rendered elements are refused by the detector", () => {
  it("a <script> beside a promo never becomes a candidate", () => {
    // The feature layer alone is not the whole defence — the exclusion lives in
    // CandidateDetector, so this must go through the detector to be meaningful.
    const html = readFileSync(join(dir, "disc-sibling-script.html"), "utf-8");
    document.body.innerHTML =
      html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";

    const seen: Element[] = [];
    const det = new CandidateDetector(undefined, { observeMutations: false });
    det.reset();
    det.onCandidate((_c, el) => seen.push(el));
    det.start();
    det.stop();

    expect(seen.some((e) => e.tagName === "SCRIPT")).toBe(false);
    expect(document.getElementById("page-script")).not.toBeNull();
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
