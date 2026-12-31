/**
 * Character n-grams — inference-contract.md section 4.
 *
 * A transliteration of the character half of `training/src/features.py`.
 *
 * The window slides by code point, not by UTF-16 unit: slicing at arbitrary
 * indices would split an emoji or any other astral character into two halves
 * and break parity without an error. The code point boundaries are found once,
 * with the same rule `Array.from` uses — a high surrogate followed by a low one
 * is one code point, any other unit is one on its own — and each n-gram is one
 * `slice` between two boundaries.
 */

/** The UTF-16 offset of every code point, then `text.length`. */
function codePointStarts(text: string): number[] {
  const starts: number[] = [];
  for (let i = 0; i < text.length; i++) {
    starts.push(i);
    const unit = text.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i++;
    }
  }
  starts.push(text.length);
  return starts;
}

function ngramsAt(normText: string, starts: readonly number[], n: number, features: string[]): void {
  const prefix = `c${n}:`;
  for (let i = 0; i + n < starts.length; i++) {
    features.push(prefix + normText.slice(starts[i], starts[i + n]));
  }
}

/** Character n-grams of one size, in document order, duplicates kept. No padding. */
export function charNgrams(normText: string, n: number): string[] {
  const features: string[] = [];
  ngramsAt(normText, codePointStarts(normText), n, features);
  return features;
}

/** Character n-grams for every size, smallest first. */
export function charFeatures(normText: string, sizes: readonly number[]): string[] {
  const starts = codePointStarts(normText);
  const features: string[] = [];
  for (const n of sizes) ngramsAt(normText, starts, n, features);
  return features;
}
