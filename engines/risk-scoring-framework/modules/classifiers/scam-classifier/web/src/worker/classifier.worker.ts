/**
 * Classifier Worker. Owns all I/O: asset loading, the ONNX session, and the
 * message protocol. Feature extraction and the logit-to-label step are the
 * pure modules in `classifier/`.
 *
 * Startup begins when the Worker is created: fetch the four assets from this
 * origin, validate the manifest, build the feature space, create the session
 * and check its input and output, then post `ready` — or `startup-error`
 * naming what failed. Nothing falls back to defaults or a partial model.
 *
 * Text reaching this Worker never leaves the device. The only network requests
 * are the static assets and the ORT WASM engine, all fetched during startup.
 */

import * as ort from 'onnxruntime-web/wasm';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

import { featureVector, type FeatureSpace, type FeatureTimings } from '../classifier/featureVector.ts';
import { featureSpace, label, parseManifest, probability, type Manifest } from '../classifier/model.ts';
import type { ClassifyRequest, StartupTimings, WorkerMessage } from './protocol.ts';

/**
 * The Worker global, narrowed to what this module uses. Declared locally
 * because TypeScript's DOM and WebWorker libs cannot both be enabled, and this
 * is stricter than the real type anyway — postMessage only accepts the
 * protocol's messages.
 */
interface WorkerScope {
  readonly location: { readonly href: string };
  addEventListener(type: 'message', listener: (event: MessageEvent<ClassifyRequest>) => void): void;
  postMessage(message: WorkerMessage): void;
}

const ctx = self as unknown as WorkerScope;

const ASSET_BASE = `${import.meta.env.BASE_URL}classifier/`;
const INPUT_NAME = 'features';
const OUTPUT_NAME = 'logit';

// The engine is served from this origin, never a CDN. Vite emits the .wasm as
// a build asset; ORT wants an absolute URL. One thread: multi-threaded WASM
// needs cross-origin isolation, and a single dot product does not need it.
ort.env.wasm.wasmPaths = { wasm: new URL(wasmUrl, ctx.location.href).href };
ort.env.wasm.numThreads = 1;

interface Classifier {
  readonly manifest: Manifest;
  readonly space: FeatureSpace;
  readonly session: ort.InferenceSession;
}

async function fetchAsset(name: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(ASSET_BASE + name);
  } catch (error) {
    throw new Error(`${name}: fetch failed (${String(error)})`);
  }
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return response;
}

async function fetchText(name: string): Promise<string> {
  return (await fetchAsset(name)).text();
}

function parseJson(name: string, text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${name}: not valid JSON`);
  }
}

/** Fail unless the graph takes `features [1, N]` float32 and returns `logit [1, 1]` (contract section 9). */
function checkSession(session: ort.InferenceSession, total: number): void {
  const describe = (meta: readonly ort.InferenceSession.ValueMetadata[]) =>
    JSON.stringify(meta.map((m) => (m.isTensor ? { name: m.name, type: m.type, shape: m.shape } : { name: m.name })));
  const matches = (
    meta: readonly ort.InferenceSession.ValueMetadata[],
    name: string,
    shape: readonly number[],
  ): boolean => {
    const only = meta.length === 1 ? meta[0] : undefined;
    return (
      only !== undefined &&
      only.isTensor &&
      only.name === name &&
      only.type === 'float32' &&
      only.shape.length === shape.length &&
      only.shape.every((dim, i) => dim === shape[i])
    );
  };

  if (!matches(session.inputMetadata, INPUT_NAME, [1, total])) {
    throw new Error(`model: expected input ${INPUT_NAME} float32 [1, ${total}], got ${describe(session.inputMetadata)}`);
  }
  if (!matches(session.outputMetadata, OUTPUT_NAME, [1, 1])) {
    throw new Error(`model: expected output ${OUTPUT_NAME} float32 [1, 1], got ${describe(session.outputMetadata)}`);
  }
}

/**
 * Startup, one phase at a time so each can be timed (metrics.md section 7).
 * `timings` is filled in as phases finish; `total` is added by the caller.
 */
async function start(timings: Partial<StartupTimings>): Promise<Classifier> {
  let mark = performance.now();
  const lap = (phase: Exclude<keyof StartupTimings, 'vocabulary' | 'idf' | 'total'>): void => {
    const now = performance.now();
    timings[phase] = now - mark;
    mark = now;
  };

  // The manifest first: an unimplemented schemaVersion must stop startup
  // before anything is interpreted under the wrong contract.
  const manifest = parseManifest(parseJson('manifest.json', await fetchText('manifest.json')));
  lap('manifest');
  const [vocabText, idfText, modelBytes] = await Promise.all([
    fetchText('vocab.json'),
    fetchText('idf.json'),
    fetchAsset('model.onnx').then((response) => response.arrayBuffer()),
  ]);
  lap('fetch');
  const keys = parseJson('vocab.json', vocabText);
  const idf = parseJson('idf.json', idfText);
  lap('parse');
  const spaceTimings = { vocabulary: 0, idf: 0 };
  const space = featureSpace(manifest, keys, idf, spaceTimings);
  Object.assign(timings, spaceTimings);
  mark = performance.now();

  let session: ort.InferenceSession;
  try {
    session = await ort.InferenceSession.create(new Uint8Array(modelBytes));
  } catch (error) {
    throw new Error(`ONNX Runtime: session creation failed (${String(error)})`);
  }
  checkSession(session, manifest.features.total);
  lap('session');
  return { manifest, space, session };
}

async function classify(classifier: Classifier, request: ClassifyRequest): Promise<WorkerMessage> {
  const { manifest, space, session } = classifier;
  const start = performance.now();

  const features = {} as FeatureTimings;
  const vector = featureVector(request.text, space, features);
  const featuresDone = performance.now();

  const outputs = await session.run({ [INPUT_NAME]: new ort.Tensor('float32', vector, [1, manifest.features.total]) });
  const onnxDone = performance.now();

  const output = outputs[OUTPUT_NAME];
  if (output === undefined || output.type !== 'float32' || output.dims.length !== 2 || output.dims[0] !== 1 || output.dims[1] !== 1) {
    throw new Error(`model: invalid output ${output === undefined ? 'missing' : `${output.type} [${output.dims.join(', ')}]`}`);
  }
  const p = probability(Number((output.data as Float32Array)[0]), manifest.temperature);
  const verdict = label(p, manifest.threshold);
  const end = performance.now();

  return {
    type: 'result',
    id: request.id,
    label: verdict,
    probability: p,
    stages: { ...features, onnx: onnxDone - featuresDone, calibration: end - onnxDone },
    totalMs: end - start,
  };
}

const startedAt = performance.now();
const startup: Partial<StartupTimings> = {};
const ready = start(startup);

ready.then(
  ({ manifest }) =>
    ctx.postMessage({
      type: 'ready',
      schemaVersion: manifest.schemaVersion,
      modelVersion: manifest.modelVersion,
      features: manifest.features.total,
      startup: { ...(startup as Omit<StartupTimings, 'total'>), total: performance.now() - startedAt },
    }),
  (error: unknown) => ctx.postMessage({ type: 'startup-error', message: String(error instanceof Error ? error.message : error) }),
);

// One session.run at a time: requests queue behind each other in arrival
// order. A request arriving before startup finishes waits for it.
let queue: Promise<unknown> = Promise.resolve();

ctx.addEventListener('message', (event: MessageEvent<ClassifyRequest>) => {
  const request = event.data;
  queue = queue.then(async () => {
    try {
      ctx.postMessage(await classify(await ready, request));
    } catch (error) {
      // Error text comes from this module, featureVector and ORT, none of
      // which embed the input.
      const message = error instanceof Error ? error.message : String(error);
      ctx.postMessage({ type: 'classify-error', id: request.id, message });
    }
  });
});
