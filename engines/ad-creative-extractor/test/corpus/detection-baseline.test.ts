/**
 * Corpus detection baseline.
 *
 * Runs the real detector over every page in `promotion-test-corpus/` and scores
 * what it finds against the corpus's own annotations. Until this existed the
 * corpus had never been pointed at the extractor it was built to test: pytest
 * only checked that the generator was self-consistent, and nothing in TypeScript
 * referenced the corpus at all.
 *
 * This is a REPORT, not a gate. Recall is expected to be low: the corpus carries
 * 97 promotional types and the extractor has 10 signals, so whole families
 * (countdown_promotion, scarcity_message, price_anchor_promotion, advertorial)
 * have no corresponding signal and cannot be detected by construction. Asserting
 * a pass/fail threshold here would produce a permanently red test that everyone
 * learns to ignore.
 *
 * The useful output is the per-type table written to test/corpus/baseline/:
 * a ranked list of which promotional types are currently undetectable, which is
 * a signal-development backlog derived from data rather than guesswork.
 *
 * Two known distortions, both structural rather than defects:
 *   - happy-dom has no layout engine, so `sticky_placement` and
 *     `standard_ad_dimensions` under-fire (the corpus README flags the same).
 *   - shadow_dom_ad hides content behind a shadow root and the frame types
 *     return empty snapshots — that is what those types were added to prove.
 *
 * Run with: npm run corpus:scan
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "fs";
import { join } from "path";
import { CandidateDetector } from "../../src/detector/CandidateDetector";
import type { AdCandidate } from "../../src/contracts";

const corpusRoot = join(__dirname, "..", "..", "promotion-test-corpus");
const pagesDir = join(corpusRoot, "pages");
const annotationsDir = join(corpusRoot, "annotations");
const outDir = join(__dirname, "baseline");

interface Instance {
  id: string;
  type: string;
  css_selector: string;
  tag_name: string;
  visible_on_initial_load: boolean;
  location: string;
}

interface Distractor {
  css_selector: string;
  kind: string;
}

interface Annotation {
  page_id: string;
  page_category: string;
  total_promotional_instances: number;
  instances: Instance[];
  negative_distractors: Distractor[];
}

/** Outcome of matching one detected element against the page's ground truth. */
type MatchKind =
  /** Detection is the annotated root, or sits inside one. */
  | "exact"
  /** Detection encloses one or more annotated roots — correct region, too coarse. */
  | "container"
  /** Detection hit an element the corpus explicitly marks non-promotional. */
  | "distractor"
  /** Detection matched nothing annotated. */
  | "spurious";

interface PageResult {
  pageId: string;
  pageCategory: string;
  annotated: number;
  detected: number;
  matchedInstanceIds: Set<string>;
  counts: Record<MatchKind, number>;
}

interface TypeStat {
  type: string;
  annotated: number;
  detected: number;
}

const annotations: Annotation[] = [];
const results: PageResult[] = [];
const typeStats = new Map<string, TypeStat>();
let totalDetections = 0;
const kindTotals: Record<MatchKind, number> = {
  exact: 0,
  container: 0,
  distractor: 0,
  spurious: 0,
};

/**
 * Classify one detected element. `closest` walks self-then-ancestors, so an
 * element inside a promo root resolves to that root; an element *above* the
 * roots resolves to null and is then checked for annotated descendants, which
 * distinguishes "too coarse" from "wrong".
 */
function classify(
  el: Element,
  instanceBySelector: Map<string, Instance>,
  distractorEls: Set<Element>
): { kind: MatchKind; instanceIds: string[] } {
  const root = el.closest("[data-promo-type]");
  if (root !== null) {
    const inst = instanceBySelector.get(`#${root.id}`);
    return { kind: "exact", instanceIds: inst ? [inst.id] : [] };
  }

  const enclosed = Array.from(el.querySelectorAll("[data-promo-type]"));
  if (enclosed.length > 0) {
    const ids = enclosed
      .map((e) => instanceBySelector.get(`#${e.id}`)?.id)
      .filter((v): v is string => v !== undefined);
    return { kind: "container", instanceIds: ids };
  }

  if (distractorEls.has(el)) return { kind: "distractor", instanceIds: [] };
  return { kind: "spurious", instanceIds: [] };
}

function scanPage(ann: Annotation): PageResult {
  const html = readFileSync(join(pagesDir, `${ann.page_id}.html`), "utf-8");
  document.body.innerHTML =
    html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";

  const instanceBySelector = new Map(
    ann.instances.map((i) => [i.css_selector, i])
  );
  const distractorEls = new Set<Element>();
  for (const d of ann.negative_distractors) {
    const el = document.querySelector(d.css_selector);
    if (el) distractorEls.add(el);
  }

  const detected: Element[] = [];
  // reset() clears the fingerprint dedup store, which otherwise persists across
  // start()/stop() by design — without it, a page sharing markup with an earlier
  // page would silently under-detect.
  const detector = new CandidateDetector(undefined, { observeMutations: false });
  detector.reset();
  detector.onCandidate((_c: AdCandidate, el: Element) => {
    detected.push(el);
  });
  detector.start();
  detector.stop();

  const counts: Record<MatchKind, number> = {
    exact: 0,
    container: 0,
    distractor: 0,
    spurious: 0,
  };
  const matchedInstanceIds = new Set<string>();

  for (const el of detected) {
    const { kind, instanceIds } = classify(el, instanceBySelector, distractorEls);
    counts[kind] += 1;
    kindTotals[kind] += 1;
    for (const id of instanceIds) matchedInstanceIds.add(id);
  }
  totalDetections += detected.length;

  for (const inst of ann.instances) {
    const stat = typeStats.get(inst.type) ?? {
      type: inst.type,
      annotated: 0,
      detected: 0,
    };
    stat.annotated += 1;
    if (matchedInstanceIds.has(inst.id)) stat.detected += 1;
    typeStats.set(inst.type, stat);
  }

  return {
    pageId: ann.page_id,
    pageCategory: ann.page_category,
    annotated: ann.instances.length,
    detected: detected.length,
    matchedInstanceIds,
    counts,
  };
}

function pct(n: number, d: number): string {
  return d === 0 ? "—" : `${((n / d) * 100).toFixed(1)}%`;
}

function buildReport(): { md: string; json: unknown } {
  const totalAnnotated = results.reduce((a, r) => a + r.annotated, 0);
  const totalMatched = results.reduce((a, r) => a + r.matchedInstanceIds.size, 0);

  const byType = Array.from(typeStats.values()).sort(
    (a, b) =>
      a.detected / a.annotated - b.detected / b.annotated ||
      b.annotated - a.annotated ||
      a.type.localeCompare(b.type)
  );
  const undetectable = byType.filter((t) => t.detected === 0);

  const lines: string[] = [];
  lines.push("# Corpus detection baseline");
  lines.push("");
  lines.push(
    "Generated by `npm run corpus:scan`. This is a **report, not a gate** — see the"
  );
  lines.push("header comment in `test/corpus/detection-baseline.test.ts` for why.");
  lines.push("");
  lines.push("## Totals");
  lines.push("");
  lines.push("| metric | value |");
  lines.push("|---|---|");
  lines.push(`| pages scanned | ${results.length} |`);
  lines.push(`| annotated instances | ${totalAnnotated} |`);
  lines.push(`| instances detected | ${totalMatched} |`);
  lines.push(`| **instance recall** | **${pct(totalMatched, totalAnnotated)}** |`);
  lines.push(`| total detections emitted | ${totalDetections} |`);
  lines.push(`| — exact (on/inside an annotated root) | ${kindTotals.exact} |`);
  lines.push(`| — container (encloses roots, too coarse) | ${kindTotals.container} |`);
  lines.push(`| — on a declared distractor | ${kindTotals.distractor} |`);
  lines.push(`| — spurious (matched nothing) | ${kindTotals.spurious} |`);
  lines.push(
    `| **detection precision** (exact / emitted) | **${pct(kindTotals.exact, totalDetections)}** |`
  );
  lines.push("");
  lines.push("## Undetectable types");
  lines.push("");
  lines.push(
    `${undetectable.length} of ${byType.length} types were never detected once. This is the`
  );
  lines.push("signal-development backlog, ordered by how much corpus evidence exists.");
  lines.push("");
  lines.push("| type | annotated | detected |");
  lines.push("|---|---:|---:|");
  for (const t of [...undetectable].sort((a, b) => b.annotated - a.annotated)) {
    lines.push(`| \`${t.type}\` | ${t.annotated} | ${t.detected} |`);
  }
  lines.push("");
  lines.push("## Recall by type");
  lines.push("");
  lines.push("| type | annotated | detected | recall |");
  lines.push("|---|---:|---:|---:|");
  for (const t of byType) {
    lines.push(
      `| \`${t.type}\` | ${t.annotated} | ${t.detected} | ${pct(t.detected, t.annotated)} |`
    );
  }
  lines.push("");

  return {
    md: lines.join("\n") + "\n",
    json: {
      pagesScanned: results.length,
      totalAnnotated,
      totalMatched,
      instanceRecall: totalAnnotated === 0 ? 0 : totalMatched / totalAnnotated,
      totalDetections,
      kindTotals,
      precision: totalDetections === 0 ? 0 : kindTotals.exact / totalDetections,
      undetectableTypes: undetectable.map((t) => t.type),
      byType: byType.map((t) => ({
        ...t,
        recall: t.annotated === 0 ? 0 : t.detected / t.annotated,
      })),
    },
  };
}

beforeAll(() => {
  // The corpus contains frame types whose src happy-dom would otherwise try to
  // load, flooding stderr with AsyncTaskManager errors as each page is torn
  // down. The attribute value still lands, which is all the scorer reads.
  const w = window as unknown as {
    happyDOM?: { settings: { disableIframePageLoading?: boolean } };
  };
  if (w.happyDOM?.settings) w.happyDOM.settings.disableIframePageLoading = true;

  const files = readdirSync(annotationsDir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  for (const f of files) {
    annotations.push(
      JSON.parse(readFileSync(join(annotationsDir, f), "utf-8")) as Annotation
    );
  }
  for (const ann of annotations) results.push(scanPage(ann));

  const { md, json } = buildReport();
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "detection.md"), md, "utf-8");
  writeFileSync(
    join(outDir, "detection.json"),
    JSON.stringify(json, null, 2) + "\n",
    "utf-8"
  );
});

describe("corpus detection baseline", () => {
  it("scans every page in the corpus", () => {
    expect(results.length).toBe(annotations.length);
    expect(results.length).toBeGreaterThan(0);
  });

  it("accounts for every annotated instance", () => {
    for (const r of results) {
      const ann = annotations.find((a) => a.page_id === r.pageId);
      expect(ann).toBeDefined();
      expect(r.annotated).toBe(ann?.total_promotional_instances);
    }
  });

  it("classifies every detection into exactly one bucket", () => {
    const summed = Object.values(kindTotals).reduce((a, b) => a + b, 0);
    expect(summed).toBe(totalDetections);
  });

  it("writes the baseline report", () => {
    const report = readFileSync(join(outDir, "detection.md"), "utf-8");
    expect(report).toContain("# Corpus detection baseline");
    expect(report).toContain("## Recall by type");
  });
});
