/**
 * Warm latency benchmark (metrics.md section 6), in the real Worker.
 *
 *   bench.html?runs=3&warmup=200
 *
 * Starts the classifier Worker, records its startup phases, then loads the
 * benchmark corpus (`npm run bench:corpus`). The first `warmup` texts are
 * classified and discarded; then every text is classified `runs` times, in
 * corpus order, one request at a time so no request waits in the Worker's
 * queue. Reports P50/P90/P95/P99, mean and max for each stage, the Worker's
 * total, and the page's round trip, with the environment they were measured in.
 *
 * The finished report is shown on the page, kept on `window.benchReport`, and
 * signalled by `data-state="done"` on the root element, for `bench.mjs`.
 *
 * Stage times come from `performance.now()` in the Worker. Unless the page is
 * cross-origin isolated, browsers coarsen that clock to 100 µs, which rounds
 * most stages to 0; the dev and preview servers send the isolating headers.
 */

import { FEATURE_STAGES } from '../classifier/featureVector.ts';
import type { ResultMessage, StartupTimings, WorkerMessage } from '../worker/protocol.ts';

const PERCENTILES = [50, 90, 95, 99] as const;
const METRICS = [...FEATURE_STAGES, 'onnx', 'calibration', 'total', 'roundTrip'] as const;

type Metric = (typeof METRICS)[number];
type Summary = Record<`p${(typeof PERCENTILES)[number]}` | 'mean' | 'max', number>;

interface CorpusRow {
  text: string;
  split: string;
}

export interface BenchReport {
  environment: {
    userAgent: string;
    hardwareConcurrency: number;
    crossOriginIsolated: boolean;
    /** Smallest step of `performance.now()` seen on the page, in ms. */
    timerStepMs: number;
  };
  corpus: { texts: number; runs: number; warmup: number; samples: number };
  startup: StartupTimings;
  latency: Record<Metric, Summary>;
}

declare global {
  interface Window {
    benchReport?: BenchReport;
  }
}

const output = document.querySelector<HTMLElement>('#output');
if (output === null) throw new Error('bench.html is missing #output');

function show(text: string): void {
  if (output !== null) output.textContent = text;
}

function integerParam(name: string, fallback: number): number {
  const value = Number(new URLSearchParams(location.search).get(name) ?? fallback);
  if (!Number.isInteger(value) || value < 0) throw new Error(`?${name} must be a non-negative integer`);
  return value;
}

/** Nearest-rank percentile of an ascending array. */
function percentile(sorted: readonly number[], p: number): number {
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN;
}

function summarize(values: readonly number[]): Summary {
  const sorted = [...values].sort((a, b) => a - b);
  return {
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    max: sorted.at(-1) ?? NaN,
  };
}

function timerStep(): number {
  let smallest = Infinity;
  for (let i = 0; i < 50; i++) {
    const start = performance.now();
    let now = start;
    while (now === start) now = performance.now();
    smallest = Math.min(smallest, now - start);
  }
  return smallest;
}

/** The Worker as request → response, one at a time. */
function connect(): { ready: Promise<StartupTimings>; classify(text: string): Promise<ResultMessage> } {
  const worker = new Worker(new URL('../worker/classifier.worker.ts', import.meta.url), { type: 'module' });
  let nextId = 0;
  const pending = new Map<number, { resolve(result: ResultMessage): void; reject(error: Error): void }>();
  let ready!: { resolve(startup: StartupTimings): void; reject(error: Error): void };
  const readyPromise = new Promise<StartupTimings>((resolve, reject) => (ready = { resolve, reject }));

  worker.addEventListener('message', (event: MessageEvent<WorkerMessage>) => {
    const message = event.data;
    if (message.type === 'ready') ready.resolve(message.startup);
    else if (message.type === 'startup-error') ready.reject(new Error(message.message));
    else {
      const waiter = pending.get(message.id);
      pending.delete(message.id);
      if (message.type === 'result') waiter?.resolve(message);
      else waiter?.reject(new Error(message.message));
    }
  });
  worker.addEventListener('error', (event) => ready.reject(new Error(event.message)));

  return {
    ready: readyPromise,
    classify(text) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        pending.set(id, { resolve, reject });
        worker.postMessage({ id, text });
      });
    },
  };
}

function format(report: BenchReport): string {
  const ms = (value: number) => value.toFixed(3).padStart(9);
  const { environment: env, corpus } = report;
  const lines = [
    `${env.userAgent}`,
    `cores ${env.hardwareConcurrency}, crossOriginIsolated ${env.crossOriginIsolated}, timer step ${env.timerStepMs.toFixed(4)} ms`,
    `${corpus.texts} texts x ${corpus.runs} runs = ${corpus.samples} samples, ${corpus.warmup} warm-up discarded`,
    '',
    `startup  ${Object.entries(report.startup).map(([phase, value]) => `${phase} ${value.toFixed(1)}`).join(', ')} ms`,
    '',
    `${'ms'.padEnd(18)}${['p50', 'p90', 'p95', 'p99', 'mean', 'max'].map((h) => h.padStart(9)).join('')}`,
  ];
  for (const metric of METRICS) {
    const s = report.latency[metric];
    lines.push(`${metric.padEnd(18)}${ms(s.p50)}${ms(s.p90)}${ms(s.p95)}${ms(s.p99)}${ms(s.mean)}${ms(s.max)}`);
  }
  return lines.join('\n');
}

async function run(): Promise<BenchReport> {
  const runs = integerParam('runs', 3);
  const warmup = integerParam('warmup', 200);
  const classifier = connect();

  show('Starting the classifier…');
  const startup = await classifier.ready;

  const response = await fetch(`${import.meta.env.BASE_URL}bench/corpus.json`);
  if (!response.ok) throw new Error(`bench/corpus.json: HTTP ${response.status}. Run npm run bench:corpus, then rebuild.`);
  const corpus = (await response.json()) as CorpusRow[];
  if (corpus.length === 0) throw new Error('bench/corpus.json is empty');

  for (let i = 0; i < Math.min(warmup, corpus.length); i++) {
    await classifier.classify(corpus[i]?.text ?? '');
  }

  const samples = Object.fromEntries(METRICS.map((metric) => [metric, [] as number[]])) as Record<Metric, number[]>;
  for (let r = 0; r < runs; r++) {
    show(`Run ${r + 1} of ${runs}…`);
    for (const row of corpus) {
      const sent = performance.now();
      const result = await classifier.classify(row.text);
      samples.roundTrip.push(performance.now() - sent);
      samples.total.push(result.totalMs);
      for (const [stage, value] of Object.entries(result.stages)) samples[stage as Metric].push(value);
    }
  }

  return {
    environment: {
      userAgent: navigator.userAgent,
      hardwareConcurrency: navigator.hardwareConcurrency,
      crossOriginIsolated: self.crossOriginIsolated,
      timerStepMs: timerStep(),
    },
    corpus: { texts: corpus.length, runs, warmup, samples: corpus.length * runs },
    startup,
    latency: Object.fromEntries(METRICS.map((metric) => [metric, summarize(samples[metric])])) as Record<Metric, Summary>,
  };
}

run().then(
  (report) => {
    window.benchReport = report;
    show(format(report));
    document.documentElement.dataset.state = 'done';
  },
  (error: unknown) => {
    show(`Benchmark failed: ${error instanceof Error ? error.message : String(error)}`);
    document.documentElement.dataset.state = 'error';
  },
);
