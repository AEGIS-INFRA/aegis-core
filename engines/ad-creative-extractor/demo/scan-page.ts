/**
 * Generic page scanner for the ad-creative extractor.
 *
 * Runs the real AegisDetectionOrchestrator over ANY saved page and reports every
 * detected creative — always to the console, and (unless --no-report) as a
 * Markdown + JSON report under demo/test_results/ named after the input file.
 *
 * Usage:
 *   npx vite-node demo/scan-page.ts <page-file> [--threshold 0.40] [--no-report]
 *
 * <page-file> is an MHTML archive (.mhtml/.mht) or a saved HTML file
 * (.html/.htm), as an absolute path or relative to the current directory.
 *
 * Examples:
 *   npx vite-node demo/scan-page.ts "demo/pages/SFGATE_ San Francisco_News_Page.mhtml"
 *   npx vite-node demo/scan-page.ts test/fixtures/news-page.html --threshold 0.70
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, relative, basename, extname } from "node:path";
import { loadPage } from "./lib/load-page";

// --- CLI parsing -----------------------------------------------------------
const argv = process.argv.slice(2);
const positional: string[] = [];
const flags = new Map<string, string | boolean>();
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a.startsWith("--")) {
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(key, next);
      i++;
    } else {
      flags.set(key, true);
    }
  } else {
    positional.push(a);
  }
}

const pageArg = positional[0];
if (pageArg === undefined) {
  console.error(
    "Usage: vite-node demo/scan-page.ts <page-file> [--threshold 0.40] [--no-report]"
  );
  process.exit(1);
}

const threshold = Number(
  flags.get("threshold") ?? process.env["AEGIS_THRESHOLD"] ?? 0.4
);
if (Number.isNaN(threshold) || threshold < 0 || threshold > 1) {
  console.error(`Invalid --threshold "${flags.get("threshold")}" — expected a number in [0, 1]`);
  process.exit(1);
}
const writeReport = flags.get("no-report") !== true;
const pagePath = resolve(process.cwd(), pageArg);

// --- Load the page and wire the globals the engine uses --------------------
const { window, sourceUrl, format } = loadPage(pagePath);
Object.assign(globalThis, {
  window,
  document: window.document,
  getComputedStyle: window.getComputedStyle.bind(window),
  MutationObserver: window.MutationObserver,
  Node: window.Node,
  Element: window.Element,
});

// --- Run the real orchestrator ---------------------------------------------
const { AegisDetectionOrchestrator } = await import("../src/orchestrator");
type AnySnapshot = { snapshotType: string; domText?: string; accessibleText?: string; linkUrls?: string[]; imageRefs?: string[]; extractionNotes: string[] };
type AnySignal = { name: string; value: number; weight: number; contribution: number; explanation: string };
type AnyCandidate = { adLikelihood: number; accessMode: string; signals: AnySignal[]; source: { tagName?: string; frameOriginHint?: string } };

const found: { snapshot: AnySnapshot; candidate: AnyCandidate }[] = [];
const consumer = {
  handle: async (snapshot: AnySnapshot, candidate: AnyCandidate) => {
    found.push({ snapshot, candidate });
  },
};

const totalNodes = window.document.body.querySelectorAll("*").length;
const start = performance.now();
const orch = new AegisDetectionOrchestrator(
  consumer as never,
  { detection: { adLikelihoodThreshold: threshold } },
  { observerConfig: { observeMutations: false } }
);
await orch.scan();
const elapsed = Math.round(performance.now() - start);

const sorted = found.sort((a, b) => b.candidate.adLikelihood - a.candidate.adLikelihood);
const counters = {
  emitted: orch.getMetrics().get("candidate.emitted"),
  belowThreshold: orch.getMetrics().get("candidate.below_threshold"),
  extracted: orch.getMetrics().get("snapshot.extraction_success"),
};

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const trunc = (s: string, n = 100) => (s.length > n ? s.slice(0, n) + "…" : s);
const labelOf = (s: AnySnapshot) => clean(s.domText ?? s.accessibleText ?? "") || "—";

// --- Console output (always) -----------------------------------------------
const rel = relative(process.cwd(), pagePath) || basename(pagePath);
console.log(`\nPage:      ${rel}  (${format}, ${sourceUrl})`);
console.log(`Engine:    AegisDetectionOrchestrator · threshold ${threshold.toFixed(2)}`);
console.log(`Scan:      ${totalNodes} nodes in ${elapsed}ms`);
console.log(`Detected:  ${found.length} creative(s) · emitted ${counters.emitted}, below-threshold ${counters.belowThreshold}, extracted ${counters.extracted}\n`);

if (sorted.length > 0) {
  const rows = sorted.map(({ snapshot, candidate }, i) => ({
    "#": String(i),
    score: candidate.adLikelihood.toFixed(2),
    snapshotType: snapshot.snapshotType,
    accessMode: candidate.accessMode,
    tag: candidate.source.tagName ?? "?",
    "text / label": trunc(labelOf(snapshot), 48),
  }));
  const cols = Object.keys(rows[0]!) as (keyof (typeof rows)[number])[];
  const width = (c: keyof (typeof rows)[number]) =>
    Math.max(c.length, ...rows.map((r) => r[c].length));
  const line = (cells: string[]) =>
    cols.map((c, i) => cells[i]!.padEnd(width(c))).join("  ");
  console.log(line(cols as string[]));
  console.log(cols.map((c) => "-".repeat(width(c))).join("  "));
  rows.forEach((r) => console.log(line(cols.map((c) => r[c]))));
  console.log("");
}

// --- Report files (unless --no-report) -------------------------------------
if (!writeReport) {
  process.exit(0);
}

const title = basename(pagePath, extname(pagePath));
const list = (arr?: string[], max = 5) => {
  if (!arr || !arr.length) return "—";
  const shown = arr.slice(0, max).map((x) => `\`${trunc(x)}\``);
  const extra = arr.length > max ? ` _(+${arr.length - max} more)_` : "";
  return shown.join(", ") + extra;
};

const md: string[] = [];
md.push(`# ${title} — detection results`);
md.push("");
md.push(`Source: \`${rel}\` (${format}, origin \`${sourceUrl}\`)`);
md.push(`Engine: \`AegisDetectionOrchestrator\` · threshold **${threshold.toFixed(2)}** · ${totalNodes} DOM nodes scanned in ${elapsed}ms`);
md.push("");
md.push(`**${found.length} creative(s) detected.** Counters — emitted: ${counters.emitted}, below threshold: ${counters.belowThreshold}, extracted: ${counters.extracted}.`);
md.push("");
md.push(`| # | Score | Snapshot type | Access mode | Tag | Text / label |`);
md.push(`|---|------:|---------------|-------------|-----|--------------|`);
sorted.forEach(({ snapshot, candidate }, i) => {
  md.push(`| ${i} | ${candidate.adLikelihood.toFixed(2)} | \`${snapshot.snapshotType}\` | \`${candidate.accessMode}\` | \`${candidate.source.tagName ?? "?"}\` | ${clean(labelOf(snapshot)).slice(0, 60)} |`);
});
md.push("");
md.push(`## Per-detection detail`);
md.push("");
sorted.forEach(({ snapshot, candidate }, i) => {
  md.push(`### [${i}] score ${candidate.adLikelihood.toFixed(2)} — \`${snapshot.snapshotType}\``);
  md.push("");
  md.push(`- **Access mode:** \`${candidate.accessMode}\``);
  md.push(`- **Source tag:** \`${candidate.source.tagName ?? "?"}\``);
  const attrs = candidate.signals
    .filter((s) => s.contribution !== 0)
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .map((s) => `${s.contribution >= 0 ? "+" : "−"}${Math.abs(s.contribution).toFixed(2)} ${s.name}`)
    .join(", ");
  md.push(`- **Detection attributes (signals):** ${attrs || "—"}`);
  md.push(`- **Text:** ${snapshot.domText ? clean(snapshot.domText).slice(0, 300) : "—"}`);
  md.push(`- **Accessible text:** ${snapshot.accessibleText ? clean(snapshot.accessibleText) : "—"}`);
  md.push(`- **Link URLs:** ${list(snapshot.linkUrls)}`);
  md.push(`- **Image refs:** ${list(snapshot.imageRefs)}`);
  md.push(`- **Frame origin:** ${candidate.source.frameOriginHint ? `\`${candidate.source.frameOriginHint}\`` : "—"}`);
  md.push(`- **Extraction notes:** ${list(snapshot.extractionNotes)}`);
  md.push("");
});

const json = {
  source: rel,
  format,
  sourceUrl,
  threshold,
  scannedNodes: totalNodes,
  scanMs: elapsed,
  counters,
  detections: sorted.map(({ snapshot, candidate }, i) => ({
    index: i,
    score: +candidate.adLikelihood.toFixed(4),
    accessMode: candidate.accessMode,
    snapshotType: snapshot.snapshotType,
    tag: candidate.source.tagName ?? null,
    frameOrigin: candidate.source.frameOriginHint ?? null,
    signals: candidate.signals
      .filter((s) => s.contribution !== 0)
      .map((s) => ({ name: s.name, value: s.value, weight: s.weight, contribution: s.contribution })),
    domText: snapshot.domText ?? null,
    accessibleText: snapshot.accessibleText ?? null,
    linkUrls: snapshot.linkUrls ?? [],
    imageRefs: snapshot.imageRefs ?? [],
    extractionNotes: snapshot.extractionNotes,
  })),
};

const here = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(here, "test_results");
mkdirSync(outDir, { recursive: true });
const stem = `${title}_test_results_threshold_${threshold.toFixed(2)}`;
writeFileSync(resolve(outDir, `${stem}.md`), md.join("\n"), "utf8");
writeFileSync(resolve(outDir, `${stem}.json`), JSON.stringify(json, null, 2), "utf8");

console.log(`Report written: demo/test_results/${stem}.md  and  ${stem}.json`);
