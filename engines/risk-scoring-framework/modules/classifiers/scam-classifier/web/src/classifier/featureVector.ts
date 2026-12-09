/**
 * Vocabulary lookup, TF-IDF and vector assembly — inference-contract.md
 * sections 5, 6 and 8.
 *
 * Every constant comes in through `FeatureSpace`, which the caller builds from
 * the exported vocabulary, IDF and manifest (D4). Nothing here is a literal
 * copy of a trained value.
 *
 * Arithmetic is float64 throughout, and the vector is narrowed to float32 once,
 * at the end, because that is what the model input is.
 */

import { charFeatures } from './charNgrams.ts';
import { STRUCTURAL_COUNT, structuralFeatures } from './metaFeatures.ts';
import { normalize } from './normalize.ts';
import { tokenize, wordNgrams } from './wordNgrams.ts';

export interface FeatureSpace {
  /** Feature key to index. Position in the exported vocabulary is the index. */
  readonly vocabulary: ReadonlyMap<string, number>;
  /** IDF per text feature index, parallel to the vocabulary. */
  readonly idf: ArrayLike<number>;
  /** Manifest `charNgrams`. */
  readonly charNgrams: readonly number[];
  /** Manifest `metaFeatureScale`. */
  readonly metaFeatureScale: number;
  /** Manifest `features.total`: text features plus the structural block. */
  readonly total: number;
}

/** The text block as sparse entries, indices ascending. */
export interface TextBlock {
  readonly indices: number[];
  readonly values: number[];
}

/**
 * Feature-extraction stages, in the order they run (metrics.md section 6).
 * ONNX inference and calibration are timed by the caller, around the model.
 */
export const FEATURE_STAGES = [
  'normalization',
  'wordFeatures',
  'charFeatures',
  'vocabularyLookup',
  'tfidf',
  'metaFeatures',
  'vectorPreparation',
] as const;

export type FeatureStage = (typeof FEATURE_STAGES)[number];

/** Milliseconds per stage, filled in by `featureVector` when it is given one. */
export type FeatureTimings = Record<FeatureStage, number>;

/** Every text feature key for an already-normalized string: words, then characters. */
export function textFeatures(normText: string, charSizes: readonly number[]): string[] {
  return [...wordNgrams(tokenize(normText)), ...charFeatures(normText, charSizes)];
}

/** Raw counts of in-vocabulary keys, by feature index. Out-of-vocabulary keys are dropped. */
function countKeys(keys: readonly string[], vocabulary: ReadonlyMap<string, number>, counts: Map<number, number>): void {
  for (const key of keys) {
    const index = vocabulary.get(key);
    if (index !== undefined) counts.set(index, (counts.get(index) ?? 0) + 1);
  }
}

/**
 * Counts times IDF, L2-normalized over the text block only (contract section
 * 6). If no key was in the vocabulary the block is empty rather than divided
 * by zero.
 */
function weigh(counts: ReadonlyMap<number, number>, idf: ArrayLike<number>): TextBlock {
  const indices = [...counts.keys()].sort((a, b) => a - b);
  const raw = indices.map((index) => (counts.get(index) ?? 0) * (idf[index] ?? 0));
  const norm = Math.sqrt(raw.reduce((sum, value) => sum + value * value, 0));
  return { indices, values: norm === 0 ? raw : raw.map((value) => value / norm) };
}

/** The text block for an already-normalized string (contract sections 5 and 6). */
export function textBlock(normText: string, space: FeatureSpace): TextBlock {
  const counts = new Map<number, number>();
  countKeys(textFeatures(normText, space.charNgrams), space.vocabulary, counts);
  return weigh(counts, space.idf);
}

/**
 * The model input for one raw string (contract section 8): text block at
 * `[0, T)`, structural block times `metaFeatureScale` at `[T, T + 16)`.
 *
 * Fails loudly if the space does not add up to `total`, because a vector of the
 * wrong length produces plausible, wrong probabilities.
 *
 * Given `timings`, records each stage's milliseconds into it. The stages are the
 * same calls `textBlock` makes, run one at a time so each can be timed; the
 * vector is identical either way.
 */
export function featureVector(text: string, space: FeatureSpace, timings?: FeatureTimings): Float32Array {
  const textCount = space.vocabulary.size;
  if (textCount + STRUCTURAL_COUNT !== space.total || space.idf.length !== textCount) {
    throw new Error(
      `Feature space mismatch: ${textCount} keys, ${space.idf.length} IDF values, ` +
        `${STRUCTURAL_COUNT} structural, manifest total ${space.total}`,
    );
  }

  let mark = performance.now();
  const lap = (stage: FeatureStage): void => {
    if (timings === undefined) return;
    const now = performance.now();
    timings[stage] = now - mark;
    mark = now;
  };

  const normText = normalize(text);
  lap('normalization');
  const words = wordNgrams(tokenize(normText));
  lap('wordFeatures');
  const chars = charFeatures(normText, space.charNgrams);
  lap('charFeatures');
  const counts = new Map<number, number>();
  countKeys(words, space.vocabulary, counts);
  countKeys(chars, space.vocabulary, counts);
  lap('vocabularyLookup');
  const block = weigh(counts, space.idf);
  lap('tfidf');
  const structural = structuralFeatures(text);
  lap('metaFeatures');

  const vector = new Float32Array(space.total);
  block.indices.forEach((index, position) => {
    vector[index] = block.values[position] ?? 0;
  });
  structural.forEach((value, offset) => {
    vector[textCount + offset] = value * space.metaFeatureScale;
  });
  lap('vectorPreparation');
  return vector;
}
