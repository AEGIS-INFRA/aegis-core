import "./style.css";
import pageHtml from "../test/fixtures/news-page.html?raw";
import { AegisDetectionOrchestrator } from "../src/orchestrator";
import type {
  AdCandidate,
  CreativeSnapshot,
  CreativeSnapshotConsumer,
} from "../src/contracts";

interface DetectedRow {
  candidate: AdCandidate;
  snapshot: CreativeSnapshot;
}

const pageEl = document.getElementById("page")!;
const thresholdInput = document.getElementById("threshold") as HTMLInputElement;
const thresholdValue = document.getElementById("threshold-value")!;
const summaryEl = document.getElementById("summary")!;
const resultsEl = document.getElementById("results")!;

// Inject the sample page body once. Detection re-runs against this DOM on every
// threshold change.
const bodyMatch = pageHtml.match(/<body[^>]*>([\s\S]*)<\/body>/i);
pageEl.innerHTML = bodyMatch?.[1] ?? pageHtml;

function bandClass(score: number): string {
  if (score >= 0.9) return "band-high";
  if (score >= 0.7) return "band-strong";
  if (score >= 0.4) return "band-possible";
  return "band-unlikely";
}

function clearOverlays(): void {
  for (const el of Array.from(document.querySelectorAll(".aegis-overlay"))) {
    el.remove();
  }
}

function renderOverlays(rows: DetectedRow[]): void {
  for (const { candidate, snapshot } of rows) {
    const { x, y, width, height } = candidate.bounds;
    if (width === 0 && height === 0) continue;
    const box = document.createElement("div");
    box.className = `aegis-overlay ${bandClass(candidate.adLikelihood)}`;
    box.style.left = `${x + window.scrollX}px`;
    box.style.top = `${y + window.scrollY}px`;
    box.style.width = `${width}px`;
    box.style.height = `${height}px`;
    const tag = document.createElement("span");
    tag.className = "aegis-overlay-tag";
    tag.textContent = `${(candidate.adLikelihood * 100).toFixed(0)}% · ${snapshot.snapshotType}`;
    box.appendChild(tag);
    document.body.appendChild(box);
  }
}

function renderPanel(rows: DetectedRow[], emitted: number): void {
  summaryEl.textContent =
    `${rows.length} extracted of ${emitted} candidate${emitted === 1 ? "" : "s"} above threshold`;

  resultsEl.innerHTML = "";
  const sorted = [...rows].sort((a, b) => b.candidate.adLikelihood - a.candidate.adLikelihood);
  for (const { candidate, snapshot } of sorted) {
    const li = document.createElement("li");
    li.className = `result ${bandClass(candidate.adLikelihood)}`;
    const notes = snapshot.extractionNotes.length > 0
      ? snapshot.extractionNotes.join(", ")
      : "—";
    li.innerHTML =
      `<div class="result-score">${(candidate.adLikelihood * 100).toFixed(0)}%</div>` +
      `<div class="result-body">` +
      `<div class="result-type">${snapshot.snapshotType}</div>` +
      `<div class="result-meta">${candidate.accessMode}</div>` +
      `<div class="result-notes">notes: ${notes}</div>` +
      `</div>`;
    resultsEl.appendChild(li);
  }
}

async function run(threshold: number): Promise<void> {
  clearOverlays();
  const rows: DetectedRow[] = [];
  const consumer: CreativeSnapshotConsumer = {
    handle: async (snapshot: CreativeSnapshot, candidate: AdCandidate) => {
      rows.push({ snapshot, candidate });
    },
  };
  const orch = new AegisDetectionOrchestrator(
    consumer,
    { detection: { adLikelihoodThreshold: threshold } },
    { observerConfig: { observeMutations: false } }
  );
  await orch.scan();
  renderOverlays(rows);
  renderPanel(rows, orch.getMetrics().get("candidate.emitted"));
}

thresholdInput.addEventListener("input", () => {
  const t = Number(thresholdInput.value);
  thresholdValue.textContent = t.toFixed(2);
  void run(t);
});

void run(Number(thresholdInput.value));
