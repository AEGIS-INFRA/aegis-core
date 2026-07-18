/**
 * Single-page scanner — a quick ad-hoc check of one saved page.
 *
 * Runs the real AegisDetectionOrchestrator over one page (MHTML or HTML) and
 * prints the detections to the console. For a tracked, multi-page report use the
 * suite runner instead: `npm run scan:all`.
 *
 * Usage:
 *   npm run scan -- <page-file> [--threshold 0.40]
 *   npx vite-node demo/scan-page.ts <page-file> [--threshold 0.40]
 */
import { resolve, relative, basename } from "node:path";
import { scanFile } from "./lib/scan";
import { consoleTable, labelOf, trunc } from "./lib/format";

const argv = process.argv.slice(2);
const positional: string[] = [];
let thresholdArg: string | undefined;
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]!;
  if (a === "--threshold") thresholdArg = argv[++i];
  else if (a.startsWith("--threshold=")) thresholdArg = a.slice("--threshold=".length);
  else if (!a.startsWith("--")) positional.push(a);
}

const pageArg = positional[0];
if (pageArg === undefined) {
  console.error("Usage: npm run scan -- <page-file> [--threshold 0.40]");
  process.exit(1);
}

const threshold = Number(thresholdArg ?? process.env["AEGIS_THRESHOLD"] ?? 0.4);
if (Number.isNaN(threshold) || threshold < 0 || threshold > 1) {
  console.error(`Invalid --threshold "${thresholdArg}" — expected a number in [0, 1]`);
  process.exit(1);
}

const pagePath = resolve(process.cwd(), pageArg);
const rel = relative(process.cwd(), pagePath) || basename(pagePath);
const r = await scanFile(pagePath, threshold, rel);

console.log(`\nPage:      ${r.source}  (${r.format}, ${r.sourceUrl})`);
console.log(`Engine:    AegisDetectionOrchestrator · threshold ${threshold.toFixed(2)}`);
console.log(`Scan:      ${r.scannedNodes} nodes in ${r.scanMs}ms`);
console.log(`Detected:  ${r.detections.length} creative(s) · emitted ${r.counters.emitted}, below-threshold ${r.counters.belowThreshold}, extracted ${r.counters.extracted}\n`);

if (r.detections.length > 0) {
  console.log(
    consoleTable(
      r.detections.map((d) => ({
        "#": String(d.index),
        score: d.score.toFixed(2),
        snapshotType: d.snapshotType,
        accessMode: d.accessMode,
        tag: d.tag ?? "?",
        "text / label": trunc(labelOf(d), 48),
      }))
    )
  );
  console.log("");
}
