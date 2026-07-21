/**
 * CTA verbs and prize mechanics (final push to 90%).
 *
 * These closed the last gap, and the failure mode is worth recording: the
 * elements were already firing promotional_language at 0.25 and simply had no
 * second signal, because the CTA vocabulary did not contain the verbs the copy
 * actually used. "Popular choice Book now" sat at 0.25 purely because "Book now"
 * was unrecognised.
 */
import { describe, it, expect } from "vitest";
import { extractPromotionalFeatures } from "./promotional";

function feat(text: string) {
  document.body.innerHTML = `<div id="p">${text}</div>`;
  return extractPromotionalFeatures(document.getElementById("p")!);
}

describe("CTA verbs added in the final push", () => {
  it.each([
    "Book now",
    "Reserve your place",
    "Reserve now",
    "Redeem",
    "See plans",
    "Get the deal",
    "Join now",
    "Upgrade now",
    "Request a demo",
    "Get a quote",
  ])("recognises %j as a call to action", (text) => {
    expect(feat(text).ctaDensity).toBeGreaterThan(0);
  });
});

describe("prize and entry mechanics", () => {
  it.each([
    "Win a year of fitness tracker",
    "Win £327 gift card",
    "Win the grand prize",
    "Enter before midnight",
    "Enter to win",
    "Enter for a chance to win",
    "Prize draw",
    "No purchase necessary",
  ])("matches %j", (text) => {
    expect(feat(text).promotionalLanguage).toBe(true);
  });

  it.each([
    ["winter collection", "win must not match inside winter"],
    ["the winning bid", "win must not match inside winning"],
    ["window shopping", "win must not match inside window"],
    ["enter your email address", "enter alone is not a prize mechanic"],
  ])("does not fire on %j — %s", (text) => {
    expect(feat(text as string).promotionalLanguage).toBe(false);
  });
});
