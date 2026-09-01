/**
 * Classifier Worker.
 *
 * Placeholder implementation: it returns a fixed result without looking at the
 * text, so the page → Worker → page round-trip can be exercised before any
 * feature extraction or model code exists. Real classification arrives with the
 * feature extractor and ONNX session.
 *
 * Text reaching this Worker never leaves the device.
 */

import type { ClassifyRequest, ClassifyResponse } from './protocol';

/**
 * The Worker global, narrowed to what this module uses. Declared locally
 * because TypeScript's DOM and WebWorker libs cannot both be enabled, and this
 * is stricter than the real type anyway — postMessage only accepts a response.
 */
interface WorkerScope {
  addEventListener(
    type: 'message',
    listener: (event: MessageEvent<ClassifyRequest>) => void,
  ): void;
  postMessage(message: ClassifyResponse): void;
}

const ctx = self as unknown as WorkerScope;

const PLACEHOLDER_LABEL = 'legitimate' as const;
const PLACEHOLDER_PROBABILITY = 0.5;

ctx.addEventListener('message', (event: MessageEvent<ClassifyRequest>) => {
  const start = performance.now();

  const response: ClassifyResponse = {
    id: event.data.id,
    label: PLACEHOLDER_LABEL,
    probability: PLACEHOLDER_PROBABILITY,
    totalMs: performance.now() - start,
  };

  ctx.postMessage(response);
});
