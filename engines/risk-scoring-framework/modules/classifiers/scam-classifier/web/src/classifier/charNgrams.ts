/**
 * Character n-grams — inference-contract.md section 4.
 *
 * A transliteration of the character half of `training/src/features.py`.
 *
 * The window slides by code point. `Array.from` splits a string into code
 * points; indexing the string directly would split an emoji or any other
 * astral character into two UTF-16 halves and break parity without an error.
 */

/** Character n-grams of one size, in document order, duplicates kept. No padding. */
export function charNgrams(normText: string, n: number): string[] {
  const codePoints = Array.from(normText);
  const prefix = `c${n}:`;
  const features: string[] = [];
  for (let start = 0; start + n <= codePoints.length; start++) {
    features.push(prefix + codePoints.slice(start, start + n).join(''));
  }
  return features;
}

/** Character n-grams for every size, smallest first. */
export function charFeatures(normText: string, sizes: readonly number[]): string[] {
  return sizes.flatMap((n) => charNgrams(normText, n));
}
