/**
 * Run the benchmark page in Chrome and print the report.
 *
 *   npm run bench                         # after npm run assets, bench:corpus, build
 *   node web/tools/bench.mjs [--runs 3] [--warmup 200] [--startups 10]
 *                            [--headed] [--chrome <path>] [--out report.json]
 *
 * Serves `dist/` from this process, with the cross-origin isolation headers
 * the dev server sends, and drives Chrome over the DevTools protocol with a
 * throwaway profile:
 *
 * 1. startup, `--startups` times with the HTTP cache disabled (cold) and as
 *    many again with it enabled after one priming load (warm), each a fresh
 *    page load of `bench.html?runs=0`, recording the Worker's phases;
 * 2. the warm benchmark, `bench.html?runs=…&warmup=…`, once.
 *
 * Writes the JSON report to `--out` or stdout and a summary to stderr: the
 * environment (CPU, OS, Chrome), startup per phase, warm latency per stage,
 * and every path the server was asked for.
 *
 * Headless by default, which is the same engine as a Chrome window but not
 * the same numbers; `--headed` opens a window. Chrome is found at the usual
 * install path, or given with `--chrome` or CHROME. No dependency: Node's
 * http, child_process and WebSocket. Tooling only: nothing here ships.
 */

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

const DIST = 'dist';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.onnx': 'application/octet-stream',
};
const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const { values: args } = parseArgs({
  options: {
    runs: { type: 'string', default: '3' },
    warmup: { type: 'string', default: '200' },
    startups: { type: 'string', default: '10' },
    headed: { type: 'boolean', default: false },
    chrome: { type: 'string' },
    out: { type: 'string' },
  },
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const log = (line = '') => process.stderr.write(line + '\n');

for (const required of ['bench.html', 'classifier/manifest.json', 'bench/corpus.json']) {
  if (!fs.existsSync(path.join(DIST, required))) {
    log(`dist/${required} is missing. Run npm run assets, npm run bench:corpus, then npm run build.`);
    process.exit(1);
  }
}
const chromePath = args.chrome ?? process.env.CHROME ?? CHROME_PATHS.find((candidate) => fs.existsSync(candidate));
if (chromePath === undefined) {
  log('Chrome not found. Pass --chrome <path> or set CHROME.');
  process.exit(1);
}

// --- static server -----------------------------------------------------------

const requested = new Map();
const notModified = new Map();
const server = http.createServer((request, response) => {
  const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
  requested.set(pathname, (requested.get(pathname) ?? 0) + 1);
  const file = path.join(DIST, pathname === '/' ? 'index.html' : pathname);
  if (!path.resolve(file).startsWith(path.resolve(DIST)) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404).end();
    return;
  }
  // Revalidate every load, as a static host does: a warm cache gets 304 and
  // keeps its copy, and with it Chrome's cached compilation of the WASM engine.
  const stat = fs.statSync(file);
  const etag = `"${stat.size}-${stat.mtimeMs}"`;
  const headers = {
    'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
    'Cache-Control': 'no-cache',
    ETag: etag,
  };
  if (request.headers['if-none-match'] === etag) {
    notModified.set(pathname, (notModified.get(pathname) ?? 0) + 1);
    response.writeHead(304, headers).end();
    return;
  }
  response.writeHead(200, headers);
  fs.createReadStream(file).pipe(response);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

// --- Chrome ------------------------------------------------------------------

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'scam-bench-'));
const chrome = spawn(
  chromePath,
  [
    ...(args.headed ? [] : ['--headless=new']),
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

async function devtoolsPort() {
  const file = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100; i++) {
    if (fs.existsSync(file)) {
      const port = fs.readFileSync(file, 'utf8').split('\n')[0];
      if (port) return port;
    }
    await wait(100);
  }
  throw new Error('Chrome did not open a DevTools port');
}

async function connect(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = targets.find((target) => target.type === 'page');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve);
    socket.addEventListener('error', reject);
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    const waiter = pending.get(message.id);
    if (waiter === undefined) return;
    pending.delete(message.id);
    if (message.error) waiter.reject(new Error(`${message.error.message}`));
    else waiter.resolve(message.result);
  });
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  return { send, close: () => socket.close() };
}

/** Load a page and wait for the benchmark's report. */
async function report(cdp, query, timeoutMs) {
  await cdp.send('Page.navigate', { url: `${origin}/bench.html?${query}` });
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    await wait(100);
    const { result } = await cdp.send('Runtime.evaluate', {
      expression: `[document.documentElement.dataset.state, document.getElementById('output')?.textContent, window.benchReport]`,
      returnByValue: true,
    });
    const [state, text, value] = result.value ?? [];
    if (state === 'done') return value;
    if (state === 'error') throw new Error(text);
  }
  throw new Error(`bench.html?${query} did not finish in ${timeoutMs / 1000} s`);
}

function summarize(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p) => sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)];
  return {
    min: sorted[0],
    p50: at(50),
    p90: at(90),
    mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    max: sorted.at(-1),
  };
}

function startupSummary(samples) {
  return Object.fromEntries(Object.keys(samples[0]).map((phase) => [phase, summarize(samples.map((s) => s[phase]))]));
}

let exitCode = 0;
try {
  const port = await devtoolsPort();
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const cdp = await connect(port);
  await cdp.send('Network.enable');

  // Cold: the whole browser cache cleared before each load. setCacheDisabled
  // would not do: it covers the page, not the Worker's own fetches.
  const startups = Number(args.startups);
  const cold = [];
  for (let i = 0; i < startups; i++) {
    log(`startup, cold cache ${i + 1}/${startups}`);
    await cdp.send('Network.clearBrowserCache');
    cold.push((await report(cdp, 'runs=0&warmup=0', 60_000)).startup);
  }

  log(`warm benchmark, ${args.runs} runs`);
  const bench = await report(cdp, `runs=${args.runs}&warmup=${args.warmup}`, 30 * 60_000);

  // Warm: after the benchmark, so a returning visitor's cache, Chrome's
  // compiled WASM included, is in place.
  const warm = [];
  for (let i = 0; i < startups; i++) {
    log(`startup, warm cache ${i + 1}/${startups}`);
    warm.push((await report(cdp, 'runs=0&warmup=0', 60_000)).startup);
  }
  cdp.close();

  const cpus = os.cpus();
  const result = {
    date: new Date().toISOString(),
    environment: {
      cpu: cpus[0]?.model.trim(),
      logicalCores: cpus.length,
      memoryGiB: Math.round(os.totalmem() / 2 ** 30),
      os: `${os.type()} ${os.release()} ${os.arch()}`,
      browser: version.Browser,
      headless: !args.headed,
      ...bench.environment,
    },
    corpus: bench.corpus,
    startup: { runs: startups, cold: startupSummary(cold), warm: startupSummary(warm) },
    latency: bench.latency,
    requests: Object.fromEntries(
      [...requested].sort().map(([pathname, count]) => [pathname, { count, notModified: notModified.get(pathname) ?? 0 }]),
    ),
  };

  const json = JSON.stringify(result, null, 2) + '\n';
  if (args.out) fs.writeFileSync(args.out, json);
  else process.stdout.write(json);

  const ms = (value) => value.toFixed(3).padStart(9);
  const env = result.environment;
  log();
  log(`${env.cpu}, ${env.logicalCores} logical cores, ${env.memoryGiB} GiB, ${env.os}`);
  log(`${env.browser}${env.headless ? ' (headless)' : ''}, isolated ${env.crossOriginIsolated}, timer step ${env.timerStepMs} ms`);
  log(`${result.corpus.texts} texts x ${result.corpus.runs} runs, ${result.corpus.warmup} warm-up discarded`);
  for (const cache of ['cold', 'warm']) {
    log();
    log(`startup, ${cache} HTTP cache, ${startups} loads${''.padEnd(4)}${['min', 'p50', 'p90', 'mean', 'max'].map((h) => h.padStart(9)).join('')}`);
    for (const [phase, s] of Object.entries(result.startup[cache])) {
      log(`  ${phase.padEnd(36)}${ms(s.min)}${ms(s.p50)}${ms(s.p90)}${ms(s.mean)}${ms(s.max)}`);
    }
  }
  log();
  log(`warm latency, ms${''.padEnd(21)}${['p50', 'p90', 'p95', 'p99', 'mean', 'max'].map((h) => h.padStart(9)).join('')}`);
  for (const [metric, s] of Object.entries(result.latency)) {
    log(`  ${metric.padEnd(36)}${ms(s.p50)}${ms(s.p90)}${ms(s.p95)}${ms(s.p99)}${ms(s.mean)}${ms(s.max)}`);
  }
  log();
  log('requests (count, of which 304):');
  for (const [pathname, { count, notModified: cached }] of Object.entries(result.requests)) {
    log(`  ${pathname.padEnd(52)}${String(count).padStart(4)}${String(cached).padStart(5)}`);
  }
} catch (error) {
  log(`Benchmark failed: ${error instanceof Error ? error.message : String(error)}`);
  exitCode = 1;
} finally {
  chrome.kill();
  server.close();
  await wait(500);
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(exitCode);
