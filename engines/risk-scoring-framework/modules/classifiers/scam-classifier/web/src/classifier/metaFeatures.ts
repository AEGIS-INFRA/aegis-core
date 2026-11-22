/**
 * The sixteen structural features — inference-contract.md section 7.
 *
 * A transliteration of `training/src/structural.py`. Computed on the raw input,
 * before normalization, and returned transformed but unscaled:
 * `metaFeatureScale` is applied once, at vector assembly.
 *
 * Lengths and tallies are in code points, never UTF-16 units: `text.length`
 * would count an emoji twice.
 */

import { EMAIL_SOURCE, PY_WHITESPACE, URL_SOURCE, WORD_CHAR } from './normalize.ts';

/** Contract order. These are feature indices `[T, T + 16)`. */
export const STRUCTURAL_NAMES = [
  'charLength',
  'wordCount',
  'urlCount',
  'emailCount',
  'digitRatio',
  'uppercaseRatio',
  'punctuationRatio',
  'exclamationCount',
  'questionCount',
  'currencySymbolCount',
  'newlineCount',
  'avgTokenLength',
  'maxTokenLength',
  'domainLikeTokenCount',
  'phoneLikeTokenCount',
  'nonAsciiRatio',
] as const;

export const STRUCTURAL_COUNT = STRUCTURAL_NAMES.length;

/**
 * Python reuses the section 1.3 patterns with `re.IGNORECASE` to count URLs and
 * emails on raw text. Under that flag Python's `[a-z]` also matches `İ`
 * (U+0130) and `ı` (U+0131), and JavaScript's `iu` does not; every other code
 * point agrees. The two are added to each `a-z` range so the sets match.
 */
function ignoringCase(source: string): string {
  return source.replaceAll('a-z', 'a-z\\u0130\\u0131');
}

const URL_PATTERN = new RegExp(ignoringCase(URL_SOURCE), 'giu');
const EMAIL_PATTERN = new RegExp(ignoringCase(EMAIL_SOURCE), 'giu');

/** Feature 13, matched against a whole token. */
const DOMAIN_LIKE = new RegExp(
  ignoringCase(`^[${WORD_CHAR}\\-]+(?:\\.[${WORD_CHAR}\\-]+)*\\.[a-z]{2,}$`),
  'iu',
);

/** Stripped from both ends of a token before the domain test. All ASCII. */
const TOKEN_EDGE_PUNCTUATION = '.,;:!?"\'()[]{}<>';

/** Feature 14: removed before counting digits. */
const PHONE_STRIP = /[+\-() ]/gu;
const PHONE_DIGIT_THRESHOLD = 7;

const WHITESPACE_RUN = new RegExp(`[${PY_WHITESPACE}]+`, 'u');
const DIGIT = /^\p{Nd}$/u;
const DIGITS = /\p{Nd}/gu;
const UPPERCASE = /^\p{Lu}$/u;
const CASED = /^[\p{Lu}\p{Ll}\p{Lt}]$/u;
const PUNCTUATION = /^\p{P}$/u;
const CURRENCY = /^\p{Sc}$/u;

/** 0 rather than NaN when the denominator is zero (contract section 7). */
function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

function countChar(text: string, char: string): number {
  return text.split(char).length - 1;
}

/** Python's `str.split()`: split on runs of Python whitespace, drop empty parts. */
function whitespaceTokens(text: string): string[] {
  return text.split(WHITESPACE_RUN).filter((token) => token.length > 0);
}

function stripEdges(token: string): string {
  let start = 0;
  let end = token.length;
  while (start < end && TOKEN_EDGE_PUNCTUATION.includes(token[start] ?? '')) start++;
  while (end > start && TOKEN_EDGE_PUNCTUATION.includes(token[end - 1] ?? '')) end--;
  return token.slice(start, end);
}

function isDomainLike(token: string): boolean {
  return DOMAIN_LIKE.test(stripEdges(token));
}

function isPhoneLike(token: string): boolean {
  return count(token.replace(PHONE_STRIP, ''), DIGITS) >= PHONE_DIGIT_THRESHOLD;
}

/** The sixteen features, in contract order, transformed and unscaled. */
export function structuralFeatures(text: string): number[] {
  let charLength = 0;
  let digits = 0;
  let uppercase = 0;
  let cased = 0;
  let punctuation = 0;
  let currency = 0;
  let nonAscii = 0;
  for (const char of text) {
    charLength++;
    if (DIGIT.test(char)) digits++;
    if (UPPERCASE.test(char)) uppercase++;
    if (CASED.test(char)) cased++;
    if (PUNCTUATION.test(char)) punctuation++;
    if (CURRENCY.test(char)) currency++;
    if ((char.codePointAt(0) ?? 0) > 0x7f) nonAscii++;
  }

  const tokens = whitespaceTokens(text);
  const tokenLengths = tokens.map((token) => Array.from(token).length);
  const totalTokenLength = tokenLengths.reduce((sum, length) => sum + length, 0);

  return [
    Math.log1p(charLength),
    Math.log1p(tokens.length),
    Math.log1p(count(text, URL_PATTERN)),
    Math.log1p(count(text, EMAIL_PATTERN)),
    ratio(digits, charLength),
    ratio(uppercase, cased),
    ratio(punctuation, charLength),
    Math.log1p(countChar(text, '!')),
    Math.log1p(countChar(text, '?')),
    Math.log1p(currency),
    Math.log1p(countChar(text, '\n')),
    Math.log1p(ratio(totalTokenLength, tokenLengths.length)),
    Math.log1p(Math.max(0, ...tokenLengths)),
    Math.log1p(tokens.filter(isDomainLike).length),
    Math.log1p(tokens.filter(isPhoneLike).length),
    ratio(nonAscii, charLength),
  ];
}
