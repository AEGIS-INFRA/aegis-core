/**
 * Classify text under Node the way the Worker does in the browser.
 *
 *   node web/tools/classify.mjs training/artifacts/onnx < inputs.jsonl
 *   node web/tools/classify.mjs training/artifacts/onnx --text "<text>"
 *
 * Same modules and same runtime as the Worker: `parseManifest` and
 * `featureSpace` over the exported package, `featureVector`, onnxruntime-web's
 * WASM build on one thread, then `probability` and `label` with the manifest's
 * temperature and threshold. Only the I/O differs — files instead of fetch.
 *
 * With stdin, each line is `{"id", "text"}` and each output line is
 * `{"id", "logit", "probability", "label"}`. `training.scripts.browser_parity`
 * compares this against scikit-learn.
 *
 * Tooling only: nothing here ships.
 */

import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

import * as ort from 'onnxruntime-web/wasm';

import { featureVector } from '../src/classifier/featureVector.ts';
import { featureSpace, label, parseManifest, probability } from '../src/classifier/model.ts';

function readJson(directory, name) {
  return JSON.parse(fs.readFileSync(path.join(directory, name), 'utf8'));
}

async function load(directory) {
  const manifest = parseManifest(readJson(directory, 'manifest.json'));
  const space = featureSpace(manifest, readJson(directory, 'vocab.json'), readJson(directory, 'idf.json'));
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create(
    new Uint8Array(fs.readFileSync(path.join(directory, 'model.fp32.onnx'))),
  );
  return { manifest, space, session };
}

async function classify({ manifest, space, session }, text) {
  const total = manifest.features.total;
  const outputs = await session.run({ features: new ort.Tensor('float32', featureVector(text, space), [1, total]) });
  const output = outputs.logit;
  if (output === undefined || output.dims.length !== 2 || output.dims[0] !== 1 || output.dims[1] !== 1) {
    throw new Error('model: output is not logit [1, 1]');
  }
  const logit = Number(output.data[0]);
  const p = probability(logit, manifest.temperature);
  return { logit, probability: p, label: label(p, manifest.threshold) };
}

const [directory, flag, text] = process.argv.slice(2);
if (directory === undefined) {
  console.error('usage: node web/tools/classify.mjs <package-dir> [--text "<text>"]');
  process.exit(2);
}

const classifier = await load(directory);

if (flag === '--text') {
  const result = await classify(classifier, text ?? '');
  console.log(`${result.probability.toFixed(4)}  ${result.label.padEnd(10)}  logit ${result.logit}`);
} else {
  // ASCII-escaped JSON out, matching what feature_parity's tool writes.
  const escape = (json) => json.replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
  for await (const line of readline.createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (line === '') continue;
    const { id, text: input } = JSON.parse(line);
    process.stdout.write(escape(JSON.stringify({ id, ...(await classify(classifier, input)) })) + '\n');
  }
}
