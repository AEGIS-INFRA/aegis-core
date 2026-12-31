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

/**
 * Milliseconds per startup phase (metrics.md section 7), in order. `fetch` is
 * the three remaining assets downloaded in parallel; `session` includes the
 * ORT WASM engine's download and compilation, which happen inside session
 * creation. `total` runs from the Worker's first line, so it also counts
 * module evaluation before the first phase.
 */
export interface StartupTimings {
  /** Fetch and validate `manifest.json`. */
  manifest: number;
  /** `vocab.json`, `idf.json` and `model.onnx`, in parallel. */
  fetch: number;
  /** `JSON.parse` of the vocabulary and IDF. */
  parse: number;
  /** Check the keys and build the vocabulary map. */
  vocabulary: number;
  /** Check the IDF values. */
  idf: number;
  /** ORT engine and model initialization, and the input/output check. */
  session: number;
  total: number;
}

/** Sent once, when the assets are loaded and the ONNX session is created. */
export interface ReadyMessage {
  type: 'ready';
  schemaVersion: number;
  modelVersion: string;
  features: number;
  startup: StartupTimings;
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
