/**
 * Runs the ad-creative extractor against the saved SFGATE page (MHTML) and logs
 * every detected ad creative to the console.
 *
 * Run with:  npx vite-node "demo/pages/detect-sfgate.ts"
 *
 * It extracts the HTML document out of the MHTML archive, loads it into a
 * happy-dom Window, wires the DOM globals the engine expects, then runs the
 * real AegisDetectionOrchestrator over it.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, basename, extname } from "node:path";
import { Window } from "happy-dom";

const here = dirname(fileURLToPath(import.meta.url));
const mhtmlPath = resolve(here, "SFGATE_ San Francisco_News_Page.mhtml");

// --- 1. Pull the text/html part out of the MHTML archive -------------------
const raw = readFileSync(mhtmlPath, "latin1");
const boundary = raw.match(/boundary="([^"]+)"/)?.[1];
if (!boundary) throw new Error("no MIME boundary found");

const segments = raw.split("--" + boundary);
const htmlSegment = segments.find((s) => /content-type:\s*text\/html/i.test(s));
if (!htmlSegment) throw new Error("no text/html part found");

// body starts after the first blank line following the part headers
const blank = htmlSegment.search(/\r?\n\r?\n/);
let body = htmlSegment.slice(blank).replace(/^\r?\n\r?\n/, "");

// decode quoted-printable, then re-decode the bytes as UTF-8
body = body.replace(/=\r?\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_m, h) =>
  String.fromCharCode(parseInt(h, 16))
);
const html = Buffer.from(body, "latin1").toString("utf8");

const bodyHtml = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;

// Save a decoded copy alongside the archive for reuse / the visual demo.
writeFileSync(resolve(here, "sfgate.html"), html, "utf8");

// --- 2. Build a DOM and wire the globals the engine uses -------------------
const window = new Window({
  url: "https://www.sfgate.com/",
  settings: {
    disableIframePageLoading: true,
    disableJavaScriptFileLoading: true,
    disableCSSFileLoading: true,
  },
});
window.document.body.innerHTML = bodyHtml;

Object.assign(globalThis, {
  window,
  document: window.document,
  getComputedStyle: window.getComputedStyle.bind(window),
  MutationObserver: window.MutationObserver,
  Node: window.Node,
  Element: window.Element,
});

// --- 3. Run the real orchestrator ------------------------------------------
const { AegisDetectionOrchestrator } = await import("../../src/orchestrator");
type AnySnapshot = { snapshotType: string; domText?: string; accessibleText?: string; linkUrls?: string[]; imageRefs?: string[]; extractionNotes: string[] };
type AnySignal = { name: string; value: number; weight: number; contribution: number; explanation: string };
type AnyCandidate = { adLikelihood: number; accessMode: string; signals: AnySignal[]; source: { tagName?: string; frameOriginHint?: string } };

const found: { snapshot: AnySnapshot; candidate: AnyCandidate }[] = [];
const consumer = {
  handle: async (snapshot: AnySnapshot, candidate: AnyCandidate) => {
    found.push({ snapshot, candidate });
  },
};

const threshold = Number(process.env["AEGIS_THRESHOLD"] ?? process.argv[2] ?? 0.4);

const totalNodes = window.document.body.querySelectorAll("*").length;
const start = performance.now();
const orch = new AegisDetectionOrchestrator(
  consumer as never,
  { detection: { adLikelihoodThreshold: threshold } },
  { observerConfig: { observeMutations: false } }
);
await orch.scan();
const elapsed = Math.round(performance.now() - start);

// --- 4. Write a results report into demo/test_results ----------------------
const sorted = found.sort((a, b) => b.candidate.adLikelihood - a.candidate.adLikelihood);
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const trunc = (s: string, n = 100) => (s.length > n ? s.slice(0, n) + "…" : s);
const list = (arr?: string[], max = 5) => {
  if (!arr || !arr.length) return "—";
  const shown = arr.slice(0, max).map((x) => `\`${trunc(x)}\``);
  const extra = arr.length > max ? ` _(+${arr.length - max} more)_` : "";
  return shown.join(", ") + extra;
};

const md: string[] = [];
md.push(`# SFGATE homepage — detection results`);
md.push("");
md.push(`Source: \`demo/pages/SFGATE_ San Francisco_News_Page.mhtml\` (saved snapshot of sfgate.com)`);
md.push(`Engine: \`AegisDetectionOrchestrator\` · threshold **${threshold.toFixed(2)}** · ${totalNodes} DOM nodes scanned in ${elapsed}ms`);
md.push("");
md.push(`**${found.length} creative(s) detected.** Counters — emitted: ${orch.getMetrics().get("candidate.emitted")}, ` +
  `below threshold: ${orch.getMetrics().get("candidate.below_threshold")}, extracted: ${orch.getMetrics().get("snapshot.extraction_success")}.`);
md.push("");

// Summary table
md.push(`| # | Score | Snapshot type | Access mode | Tag | Text / label |`);
md.push(`|---|------:|---------------|-------------|-----|--------------|`);
sorted.forEach(({ snapshot, candidate }, i) => {
  const text = clean(snapshot.domText ?? snapshot.accessibleText ?? "").slice(0, 60) || "—";
  md.push(`| ${i} | ${candidate.adLikelihood.toFixed(2)} | \`${snapshot.snapshotType}\` | \`${candidate.accessMode}\` | \`${candidate.source.tagName ?? "?"}\` | ${text} |`);
});
md.push("");

// Per-detection detail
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

const outDir = resolve(here, "../test_results");
mkdirSync(outDir, { recursive: true });
const sourceBase = basename(mhtmlPath, extname(mhtmlPath));
const stem = `${sourceBase}_test_results_threshold_${threshold.toFixed(2)}`;
writeFileSync(resolve(outDir, `${stem}.md`), md.join("\n"), "utf8");

// Machine-readable JSON companion (full, untruncated values).
const json = {
  source: basename(mhtmlPath),
  threshold,
  scannedNodes: totalNodes,
  scanMs: elapsed,
  counters: {
    emitted: orch.getMetrics().get("candidate.emitted"),
    belowThreshold: orch.getMetrics().get("candidate.below_threshold"),
    extracted: orch.getMetrics().get("snapshot.extraction_success"),
  },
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
writeFileSync(resolve(outDir, `${stem}.json`), JSON.stringify(json, null, 2), "utf8");

console.log(`\nScanned ${totalNodes} nodes in ${elapsed}ms — detected ${found.length} creative(s) at threshold ${threshold.toFixed(2)}.`);
console.log(`Results written to: demo/test_results/${stem}.md  and  ${stem}.json`);
