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
 * Output is test/corpus/results.md (human) and results.json (machine): a run
 * summary, an aggregate table, a per-page table, and per-type recall. The
 * per-type view is the useful one — a ranked list of which promotional types are
 * currently undetectable, i.e. a signal-development backlog derived from data.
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
const outDir = join(__dirname);

interface Instance {
  id: string;
  type: string;
  css_selector: string;
  tag_name: string;
  visible_on_initial_load: boolean;
  location: string;
}

interface Annotation {
  page_id: string;
  page_category: string;
  total_promotional_instances: number;
  instances: Instance[];
  negative_distractors: { css_selector: string; kind: string }[];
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
  sizeBytes: number;
  startedAtMs: number;
  endedAtMs: number;
  durationMs: number;
  expected: number;
  detectedInstances: number;
  emitted: number;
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
let totalEmitted = 0;
let runStartedAtMs = 0;
let runEndedAtMs = 0;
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
  const raw = readFileSync(join(pagesDir, `${ann.page_id}.html`), "utf-8");
  document.body.innerHTML =
    raw.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? "";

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

  // Times the detector only — page read and DOM mount are deliberately outside
  // the window, so the number reflects detection cost rather than fixture I/O.
  const startedAtMs = Date.now();
  const t0 = performance.now();
  detector.start();
  detector.stop();
  const durationMs = performance.now() - t0;
  const endedAtMs = Date.now();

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
  totalEmitted += detected.length;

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
    sizeBytes: Buffer.byteLength(raw, "utf-8"),
    startedAtMs,
    endedAtMs,
    durationMs,
    expected: ann.instances.length,
    detectedInstances: matchedInstanceIds.size,
    emitted: detected.length,
    counts,
  };
}

// ---------------------------------------------------------------------------
// formatting helpers
// ---------------------------------------------------------------------------

function pct(n: number, d: number): string {
  return d === 0 ? "—" : `${((n / d) * 100).toFixed(1)}%`;
}

/** Wall-clock time of day, ms precision — pairs with durationMs per row. */
function clock(ms: number): string {
  const d = new Date(ms);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`;
}

function kb(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function ms(n: number): string {
  return `${n.toFixed(1)} ms`;
}

function median(xs: number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 0 ? (s[mid - 1]! + s[mid]!) / 2 : s[mid]!;
}

function buildReport(): { md: string; json: unknown } {
  const totalExpected = results.reduce((a, r) => a + r.expected, 0);
  const totalDetected = results.reduce((a, r) => a + r.detectedInstances, 0);
  const durations = results.map((r) => r.durationMs);
  const totalDetectorMs = durations.reduce((a, b) => a + b, 0);
  const wallMs = runEndedAtMs - runStartedAtMs;

  const byType = Array.from(typeStats.values()).sort(
    (a, b) =>
      a.detected / a.annotated - b.detected / b.annotated ||
      b.annotated - a.annotated ||
      a.type.localeCompare(b.type)
  );
  const undetectable = byType.filter((t) => t.detected === 0);
  const perfect = results.filter((r) => r.detectedInstances === r.expected).length;
  const zero = results.filter((r) => r.detectedInstances === 0).length;

  const L: string[] = [];
  L.push("# Corpus detection results");
  L.push("");
  L.push(
    `Generated by \`npm run corpus:scan\` on ${new Date(runStartedAtMs).toISOString()}.`
  );
  L.push("");
  L.push(
    "> **This is a report, not a pass/fail gate.** The corpus carries 97 promotional"
  );
  L.push(
    "> types; the detector has 10 signals. Families such as `countdown_promotion` and"
  );
  L.push(
    "> `advertorial` have no corresponding signal and cannot be detected by"
  );
  L.push(
    "> construction, so a recall threshold here would be permanently red. See"
  );
  L.push("> `test/corpus/README.md` before drawing conclusions from these numbers.");
  L.push("");

  // ---- run summary ----
  L.push("## Run summary");
  L.push("");
  L.push("| | |");
  L.push("|---|---|");
  L.push(`| Pages scanned | ${results.length} |`);
  L.push(`| Corpus size | ${kb(results.reduce((a, r) => a + r.sizeBytes, 0))} |`);
  L.push(`| Wall-clock duration | ${(wallMs / 1000).toFixed(2)} s |`);
  L.push(`| Detector time (sum) | ${(totalDetectorMs / 1000).toFixed(2)} s |`);
  L.push(`| Detector time per page (mean) | ${ms(totalDetectorMs / results.length)} |`);
  L.push(`| Detector time per page (median) | ${ms(median(durations))} |`);
  L.push(`| Detector time per page (max) | ${ms(Math.max(...durations))} |`);
  L.push(`| Environment | happy-dom (no layout engine) |`);
  L.push("");

  // ---- aggregate ----
  L.push("## Aggregate results");
  L.push("");
  L.push("| Metric | Value | Notes |");
  L.push("|---|---:|---|");
  L.push(`| Expected ads | ${totalExpected} | annotated promotional instances |`);
  L.push(`| Detected ads | ${totalDetected} | annotated instances the detector found |`);
  L.push(
    `| **Accuracy (recall)** | **${pct(totalDetected, totalExpected)}** | detected ÷ expected |`
  );
  L.push(`| Detections emitted | ${totalEmitted} | raw candidates returned |`);
  L.push(
    `| — exact | ${kindTotals.exact} | on, or inside, an annotated root |`
  );
  L.push(
    `| — container | ${kindTotals.container} | encloses annotated roots; right region, too coarse |`
  );
  L.push(
    `| — distractor | ${kindTotals.distractor} | fired on a declared non-promotional element |`
  );
  L.push(
    `| — spurious | ${kindTotals.spurious} | matched nothing annotated |`
  );
  L.push(
    `| **Precision** | **${pct(kindTotals.exact, totalEmitted)}** | exact ÷ emitted |`
  );
  L.push(`| Pages at 100% recall | ${perfect} / ${results.length} | ${pct(perfect, results.length)} |`);
  L.push(`| Pages at 0% recall | ${zero} / ${results.length} | ${pct(zero, results.length)} |`);
  L.push(`| Types covered | ${byType.length} | |`);
  L.push(`| Types never detected | ${undetectable.length} | see backlog below |`);
  L.push("");

  // ---- per page ----
  L.push("## Per-page results");
  L.push("");
  L.push(
    "`Start`/`End` are wall-clock times for the detector run only; page read and DOM"
  );
  L.push("mount sit outside the timed window.");
  L.push("");
  L.push(
    "| Page | Category | Size | Start | End | Duration | Expected | Detected | Accuracy |"
  );
  L.push("|---|---|---:|---|---|---:|---:|---:|---:|");
  for (const r of results) {
    L.push(
      `| \`${r.pageId}\` | ${r.pageCategory} | ${kb(r.sizeBytes)} | ${clock(r.startedAtMs)} | ${clock(r.endedAtMs)} | ${ms(r.durationMs)} | ${r.expected} | ${r.detectedInstances} | ${pct(r.detectedInstances, r.expected)} |`
    );
  }
  L.push("");

  // ---- backlog ----
  L.push("## Types never detected");
  L.push("");
  L.push(
    `${undetectable.length} of ${byType.length} types were never detected once — the`
  );
  L.push("signal-development backlog, ordered by how much corpus evidence exists.");
  L.push("");
  L.push("| Type | Expected | Detected |");
  L.push("|---|---:|---:|");
  for (const t of [...undetectable].sort((a, b) => b.annotated - a.annotated)) {
    L.push(`| \`${t.type}\` | ${t.annotated} | ${t.detected} |`);
  }
  L.push("");

  // ---- per type ----
  L.push("## Accuracy by type");
  L.push("");
  L.push("| Type | Expected | Detected | Accuracy |");
  L.push("|---|---:|---:|---:|");
  for (const t of byType) {
    L.push(
      `| \`${t.type}\` | ${t.annotated} | ${t.detected} | ${pct(t.detected, t.annotated)} |`
    );
  }
  L.push("");

  return {
    md: L.join("\n") + "\n",
    json: {
      generatedAt: new Date(runStartedAtMs).toISOString(),
      run: {
        pagesScanned: results.length,
        corpusBytes: results.reduce((a, r) => a + r.sizeBytes, 0),
        wallMs,
        detectorMsTotal: totalDetectorMs,
        detectorMsMean: totalDetectorMs / results.length,
        detectorMsMedian: median(durations),
        detectorMsMax: Math.max(...durations),
      },
      aggregate: {
        expected: totalExpected,
        detected: totalDetected,
        accuracy: totalExpected === 0 ? 0 : totalDetected / totalExpected,
        emitted: totalEmitted,
        kindTotals,
        precision: totalEmitted === 0 ? 0 : kindTotals.exact / totalEmitted,
        pagesFullRecall: perfect,
        pagesZeroRecall: zero,
        typesCovered: byType.length,
        typesNeverDetected: undetectable.length,
      },
      pages: results.map((r) => ({
        pageId: r.pageId,
        pageCategory: r.pageCategory,
        sizeBytes: r.sizeBytes,
        startedAt: new Date(r.startedAtMs).toISOString(),
        endedAt: new Date(r.endedAtMs).toISOString(),
        durationMs: r.durationMs,
        expected: r.expected,
        detected: r.detectedInstances,
        emitted: r.emitted,
        accuracy: r.expected === 0 ? 0 : r.detectedInstances / r.expected,
        counts: r.counts,
      })),
      undetectableTypes: undetectable.map((t) => t.type),
      byType: byType.map((t) => ({
        ...t,
        accuracy: t.annotated === 0 ? 0 : t.detected / t.annotated,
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

  runStartedAtMs = Date.now();
  for (const ann of annotations) results.push(scanPage(ann));
  runEndedAtMs = Date.now();

  const { md, json } = buildReport();
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "results.md"), md, "utf-8");
  writeFileSync(
    join(outDir, "results.json"),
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
      expect(r.expected).toBe(ann?.total_promotional_instances);
    }
  });

  it("never reports more detected instances than expected", () => {
    for (const r of results) {
      expect(r.detectedInstances).toBeLessThanOrEqual(r.expected);
    }
  });

  it("classifies every detection into exactly one bucket", () => {
    const summed = Object.values(kindTotals).reduce((a, b) => a + b, 0);
    expect(summed).toBe(totalEmitted);
  });

  it("writes the results report", () => {
    const report = readFileSync(join(outDir, "results.md"), "utf-8");
    expect(report).toContain("# Corpus detection results");
    expect(report).toContain("## Aggregate results");
    expect(report).toContain("## Per-page results");
  });
});
