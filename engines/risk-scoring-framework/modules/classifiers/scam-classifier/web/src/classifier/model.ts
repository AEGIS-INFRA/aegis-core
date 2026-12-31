/**
 * The manifest, and what happens to the model's logit — inference-contract.md
 * sections 10 and 11.
 *
 * Pure functions: the Worker fetches the assets and runs the ONNX session, and
 * hands the parsed JSON and the logit to this module. Temperature, threshold
 * and every feature count come from the manifest (D4); the only literal is
 * the schema version this runtime implements.
 */

import type { FeatureSpace } from './featureVector.ts';
import { STRUCTURAL_COUNT } from './metaFeatures.ts';

/** The contract version this runtime implements. Anything else is rejected (D5). */
export const SCHEMA_VERSION = 1;

/** Index 1 is the modelled class: a larger logit means more scam-like. */
export const CLASSES = ['legitimate', 'scam'] as const;

/** The word n-gram sizes `wordNgrams.ts` builds. */
const WORD_NGRAMS = [1, 2] as const;

export type Label = (typeof CLASSES)[number];

export interface Manifest {
  readonly schemaVersion: number;
  readonly modelVersion: string;
  readonly features: { readonly text: number; readonly meta: number; readonly total: number };
  readonly charNgrams: readonly number[];
  readonly metaFeatureScale: number;
  readonly temperature: number;
  readonly threshold: number;
}

function fail(problem: string): never {
  throw new Error(`manifest.json: ${problem}`);
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 0;
}

function isSizes(value: unknown): value is number[] {
  return Array.isArray(value) && value.length > 0 && value.every((n) => isCount(n) && n > 0);
}

/**
 * Validate parsed `manifest.json`. Rejects an unimplemented `schemaVersion`
 * before reading anything else, because a newer manifest may mean different
 * things by the same field names. Every other field is checked for shape, and
 * the feature counts for consistency with the structural block this runtime
 * builds. Nothing is defaulted.
 */
export function parseManifest(json: unknown): Manifest {
  if (typeof json !== 'object' || json === null) fail('not a JSON object');
  const m = json as Record<string, unknown>;

  if (m.schemaVersion !== SCHEMA_VERSION) {
    fail(`schemaVersion ${String(m.schemaVersion)} is not implemented; this runtime implements ${SCHEMA_VERSION}`);
  }
  if (typeof m.modelVersion !== 'string' || m.modelVersion === '') fail('modelVersion must be a non-empty string');

  const classes = m.classes;
  if (!Array.isArray(classes) || classes.length !== CLASSES.length || classes.some((c, i) => c !== CLASSES[i])) {
    fail(`classes must be ${JSON.stringify(CLASSES)}, got ${JSON.stringify(classes)}`);
  }

  const features = m.features as Record<string, unknown> | null | undefined;
  if (typeof features !== 'object' || features === null) fail('features must be an object');
  const { text, meta, total } = features;
  if (!isCount(text) || !isCount(meta) || !isCount(total)) fail('features.text, .meta and .total must be counts');
  if (meta !== STRUCTURAL_COUNT) fail(`features.meta is ${meta}; this runtime builds ${STRUCTURAL_COUNT} structural features`);
  if (text + meta !== total) fail(`features.text ${text} + features.meta ${meta} != features.total ${total}`);

  if (!isSizes(m.charNgrams)) fail('charNgrams must be a non-empty list of positive integers');
  // wordNgrams.ts builds unigrams and bigrams only (contract section 3), so any
  // other sizes would be silently ignored rather than honoured.
  const words = m.wordNgrams;
  if (!Array.isArray(words) || words.length !== WORD_NGRAMS.length || words.some((n, i) => n !== WORD_NGRAMS[i])) {
    fail(`wordNgrams must be ${JSON.stringify(WORD_NGRAMS)}, the sizes this runtime builds; got ${JSON.stringify(words)}`);
  }

  const { metaFeatureScale, temperature, threshold } = m;
  if (typeof metaFeatureScale !== 'number' || !Number.isFinite(metaFeatureScale)) fail('metaFeatureScale must be a finite number');
  if (typeof temperature !== 'number' || !(temperature > 0) || !Number.isFinite(temperature)) fail('temperature must be a positive number');
  if (typeof threshold !== 'number' || !(threshold >= 0 && threshold <= 1)) fail('threshold must be in [0, 1]');

  return {
    schemaVersion: SCHEMA_VERSION,
    modelVersion: m.modelVersion,
    features: { text, meta, total },
    charNgrams: m.charNgrams,
    metaFeatureScale,
    temperature,
    threshold,
  };
}

/**
 * The feature space from a validated manifest and the parsed `vocab.json` and
 * `idf.json`. Fails if either disagrees with `features.text` or a key repeats,
 * because the index of a key is its position and a duplicate would shift
 * every key after it.
 *
 * Given `timings`, records the milliseconds spent checking the keys and
 * building the vocabulary map, and checking the IDF values.
 */
export function featureSpace(
  manifest: Manifest,
  keys: unknown,
  idf: unknown,
  timings?: { vocabulary: number; idf: number },
): FeatureSpace {
  const expected = manifest.features.text;
  const start = performance.now();
  if (!Array.isArray(keys) || keys.length !== expected || keys.some((k) => typeof k !== 'string')) {
    throw new Error(`vocab.json: expected ${expected} string keys`);
  }
  const vocabulary = new Map<string, number>(keys.map((key: string, index) => [key, index]));
  if (vocabulary.size !== expected) {
    throw new Error(`vocab.json: ${expected - vocabulary.size} duplicate keys`);
  }
  const vocabularyDone = performance.now();

  if (!Array.isArray(idf) || idf.length !== expected || idf.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
    throw new Error(`idf.json: expected ${expected} finite numbers`);
  }
  if (timings !== undefined) {
    timings.vocabulary = vocabularyDone - start;
    timings.idf = performance.now() - vocabularyDone;
  }

  return {
    vocabulary,
    idf: idf as number[],
    charNgrams: manifest.charNgrams,
    metaFeatureScale: manifest.metaFeatureScale,
    total: manifest.features.total,
  };
}

/** Contract section 10: the calibrated probability that the input is scam. */
export function probability(logit: number, temperature: number): number {
  return 1 / (1 + Math.exp(-logit / temperature));
}

/** Contract section 10: `scam` at or above the manifest threshold. */
export function label(p: number, threshold: number): Label {
  return p >= threshold ? 'scam' : 'legitimate';
}
