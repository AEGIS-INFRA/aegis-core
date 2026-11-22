/**
 * Word tokenization and word n-grams — inference-contract.md sections 2 and 3.
 *
 * A transliteration of the word half of `training/src/features.py`.
 */

import { WORD_CHAR } from './normalize.ts';

const TOKEN = new RegExp(`[${WORD_CHAR}]+`, 'gu');

const UNIGRAM_PREFIX = 'w1:';
const BIGRAM_PREFIX = 'w2:';

/** Maximal runs of letters, digits and underscore. Empty input gives no tokens. */
export function tokenize(normText: string): string[] {
  return normText.match(TOKEN) ?? [];
}

/**
 * Unigrams then bigrams, in document order, duplicates kept: term frequency is
 * a raw count (contract section 6.1). Bigrams join with one U+0020 and have no
 * start or end padding.
 */
export function wordNgrams(tokens: readonly string[]): string[] {
  const features = tokens.map((token) => UNIGRAM_PREFIX + token);
  for (let index = 1; index < tokens.length; index++) {
    features.push(`${BIGRAM_PREFIX}${tokens[index - 1]} ${tokens[index]}`);
  }
  return features;
}
