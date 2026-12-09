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

import type { FeatureTimings } from '../classifier/featureVector.ts';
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

/**
 * Milliseconds per stage of one classification (metrics.md section 6): the
 * feature-extraction stages, then `onnx` (tensor creation and `session.run`)
 * and `calibration` (output check, temperature and threshold).
 */
export type StageTimings = FeatureTimings & { onnx: number; calibration: number };

export interface ResultMessage {
  type: 'result';
  id: number;
  label: Label;
  probability: number;
  stages: StageTimings;
  /** Request received to response ready, including every stage. */
  totalMs: number;
}

/** One classification failed. The message never embeds the text. */
export interface ClassifyErrorMessage {
  type: 'classify-error';
  id: number;
  message: string;
}

export type WorkerMessage = ReadyMessage | StartupErrorMessage | ResultMessage | ClassifyErrorMessage;
