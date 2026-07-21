/**
 * Social-proof phrasing (Fix 2).
 *
 * Every pattern in this family previously missed real copy by a character or two
 * while nominally covering the concept, which held social_proof_promotion at
 * 23.4%. These cases are the specific near-misses, kept as regressions because
 * the failure mode is invisible: the concept looks covered, so nobody re-reads
 * the regex.
 */
import { describe, it, expect } from "vitest";
import { extractPromotionalFeatures } from "./promotional";

function promo(text: string): boolean {
  document.body.innerHTML = `<div id="p">${text}</div>`;
  return extractPromotionalFeatures(document.getElementById("p")!)
    .promotionalLanguage;
}

describe("social proof — the near-misses that were failing", () => {
  it.each([
    ["Bestseller", "one word; the separator in best[- ]seller was mandatory"],
    ["Best seller", "spaced form still works"],
    ["Best-selling", "hyphenated form still works"],
    ["Popular choice", "only 'most popular' was listed"],
    ["Most popular", "original form still works"],
    ["Join 12,000+ members", "the + could not be consumed"],
    ["Join over 5,000 subscribers", "original form still works"],
    ["Over 1M downloads", "K/M suffix and 'downloads' were both missing"],
    ["Over 250K users", "K suffix"],
    ["Editor's favorite", "not covered at all"],
    ["Editors choice", "plural, no apostrophe"],
    ["Staff favourite", "British spelling"],
    ["Trusted by teams everywhere", "already worked"],
    ["Rated 4.8/5", "already worked"],
  ])("matches %j — %s", (text) => {
    expect(promo(text as string)).toBe(true);
  });
});

describe("social proof — must not over-fire", () => {
  it.each([
    "best selling point of the argument",
    "popular science",
    "join the discussion",
    "over the weekend",
    "editorial standards",
    "our staff directory",
  ])("does not fire on %j", (text) => {
    expect(promo(text)).toBe(false);
  });
});
