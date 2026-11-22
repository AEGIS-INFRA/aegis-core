/**
 * Message contract between the page and the classifier Worker.
 *
 * Text crosses into the Worker and results cross back; nothing else does. No
 * message from the Worker carries the classified text or anything derived
 * from it beyond the label and probability (inference-contract.md section 13).
 *
 * Requests carry an id because typing fires many of them and postMessage gives
 * no ordering guarantee — the page uses the id to ignore stale responses.
 */

import type { Label } from '../classifier/model.ts';

export interface ClassifyRequest {
  id: number;
  text: string;
}

/** Sent once, when the assets are loaded and the ONNX session is created. */
export interface ReadyMessage {
  type: 'ready';
  schemaVersion: number;
  modelVersion: string;
  features: number;
  startupMs: number;
}

/** Sent once, instead of `ready`, if startup failed. The Worker stays unusable. */
export interface StartupErrorMessage {
  type: 'startup-error';
  message: string;
}

export interface ResultMessage {
  type: 'result';
  id: number;
  label: Label;
  probability: number;
  /** Normalization through the assembled Float32Array. */
  featuresMs: number;
  /** Tensor creation and `session.run`. */
  onnxMs: number;
  /** Request received to response ready, including both of the above. */
  totalMs: number;
}

/** One classification failed. The message never embeds the text. */
export interface ClassifyErrorMessage {
  type: 'classify-error';
  id: number;
  message: string;
}

export type WorkerMessage = ReadyMessage | StartupErrorMessage | ResultMessage | ClassifyErrorMessage;
