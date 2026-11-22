/**
 * Text normalization — inference-contract.md section 1.
 *
 * A transliteration of `training/src/normalize.py`, which owns the placeholder
 * patterns (D2). Where Python and JavaScript regular expressions mean different
 * things, this file spells out what Python means rather than using the
 * JavaScript shorthand. Each case was found by comparing the two languages over
 * every Unicode code point; the parity fixtures cover all of them:
 *
 * - `\d` is ASCII-only in JavaScript, even with the `u` flag. Python's is every
 *   `Nd` code point, so this file writes `\p{Nd}`.
 * - `\s` differs in six code points: Python also counts U+001C–U+001F and
 *   U+0085, and JavaScript also counts U+FEFF. `PY_WHITESPACE` is Python's set.
 * - `\b` is ASCII-only in JavaScript, so `é` is not a word character there.
 *   It is written out as Python defines it: a word character on exactly one
 *   side. "Not followed by a word character" is not enough, because an amount
 *   can end in a comma: Python backtracks `500,` to `500` to find the boundary
 *   and leaves the comma in the text.
 *
 * Pure functions over strings. No DOM, no fetch, no globals.
 */

/**
 * Python's `str.isspace()` set, which is also what its `\s` and `str.split()`
 * use. Written out because JavaScript's `\s` is a different set.
 */
export const PY_WHITESPACE =
  '\\t\\n\\v\\f\\r\\u001c-\\u001f \\u0085\\u00a0\\u1680\\u2000-\\u200a' +
  '\\u2028\\u2029\\u202f\\u205f\\u3000';

/** Python's `\w` on `str`: identical to this class on every code point both assign. */
export const WORD_CHAR = '\\p{L}\\p{N}_';

const DIGIT = '\\p{Nd}';
const NOT_SPACE = `[^${PY_WHITESPACE}]`;
const WORD = `[${WORD_CHAR}]`;
const WORD_BOUNDARY = `(?:(?<=${WORD})(?!${WORD})|(?<!${WORD})(?=${WORD}))`;

const CURRENCY_SYMBOLS = '$\\u20ac\\u00a3\\u00a5\\u20b9\\u20a6\\u20a9';
const CURRENCY_CODES = 'usd|eur|gbp|jpy|inr|cad|aud|chf|cny|nzd';
const AMOUNT = `${DIGIT}[${DIGIT},]*(?:\\.${DIGIT}+)?`;
const PHONE_SEPARATOR = '[ .\\-()]{0,2}';

/**
 * The URL and email patterns, as sources. The structural features count the
 * same patterns on raw text with case ignored (contract section 7), so they are
 * exported for that rather than written twice.
 */
export const URL_SOURCE = `(?:[a-z][a-z0-9+.\\-]*://|www\\.)${NOT_SPACE}+`;
export const EMAIL_SOURCE = '[a-z0-9._%+\\-]+@[a-z0-9.\\-]+\\.[a-z]{2,}';

/** Contract section 1.3, in the contract's order. Each pattern is global. */
export const PLACEHOLDER_RULES: ReadonlyArray<readonly [string, RegExp]> = [
  ['__url__', new RegExp(URL_SOURCE, 'gu')],
  ['__email__', new RegExp(EMAIL_SOURCE, 'gu')],
  ['__phone__', new RegExp(`\\+?${DIGIT}(?:${PHONE_SEPARATOR}${DIGIT}){6,}`, 'gu')],
  [
    '__money__',
    new RegExp(
      `[${CURRENCY_SYMBOLS}] ?${AMOUNT}${WORD_BOUNDARY}` +
        `|${AMOUNT} ?(?:${CURRENCY_CODES})${WORD_BOUNDARY}` +
        `|(?:${CURRENCY_CODES}) ?${AMOUNT}${WORD_BOUNDARY}`,
      'gu',
    ),
  ],
  ['__num__', new RegExp(`${DIGIT}{2,}`, 'gu')],
];

const WHITESPACE_RUN = new RegExp(`[${PY_WHITESPACE}]+`, 'gu');

/** Apply the placeholder rules, in order, to an already-lowercased string. */
export function substitutePlaceholders(text: string): string {
  let result = text;
  for (const [token, pattern] of PLACEHOLDER_RULES) {
    result = result.replace(pattern, ` ${token} `);
  }
  return result;
}

/**
 * Python's `" ".join(text.split())`: runs of whitespace become one U+0020, and
 * both ends are trimmed. `String.prototype.trim` is not used because it trims
 * JavaScript's whitespace set, not Python's.
 */
export function collapseWhitespace(text: string): string {
  return text
    .split(WHITESPACE_RUN)
    .filter((part) => part.length > 0)
    .join(' ');
}

/** Raw text to `normText`: NFKC, lowercase, placeholders, whitespace. */
export function normalize(text: string): string {
  const folded = text.normalize('NFKC').toLowerCase();
  return collapseWhitespace(substitutePlaceholders(folded));
}
