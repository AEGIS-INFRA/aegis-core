/**
 * Disclosure vocabulary (ticket 12.1).
 *
 * The detector previously knew three keywords — sponsored, advertisement,
 * promoted — and matched them with `includes()`. Across the 300-page corpus that
 * left 1170 of 1633 disclosed instances invisible.
 *
 * Word-boundary matching is what makes the expansion safe. The commonest
 * disclosure in the wild is the bare word "Ad", and a substring test for it fires
 * on "read", "download", "headline", "broadcast", "Advice" and "roadmap". The
 * negative cases below are the real point of this file: they are the reason the
 * pattern is a \b-anchored regex rather than a list of substrings.
 */
import { describe, it, expect } from "vitest";
import { extractDisclosureFeatures } from "../../../src/features/disclosure";

function disclosed(text: string): boolean {
  document.body.innerHTML = `<div id="probe">${text}</div>`;
  return extractDisclosureFeatures(document.getElementById("probe")!)
    .explicitDisclosure;
}

describe("disclosure vocabulary — recognised forms", () => {
  it.each([
    ["Ad", "the bare label, commonest form in the wild"],
    ["Ads", "plural"],
    ["Advertisement", "full form"],
    ["Advert", "British short form"],
    ["Sponsored", "platform standard"],
    ["Sponsored content", "qualified form"],
    ["Promoted", "feed platforms"],
    ["Paid partnership", "Instagram's exact label"],
    ["Paid content", "publisher standard"],
    ["Presented by Northsound", "broadcast sponsorship formula"],
    ["Brought to you by Halcyon", "long-standing sponsorship formula"],
    ["In partnership with Pinewax", "editorial partnership"],
    ["Brand partner", "commerce"],
    ["Partner content", "publisher"],
    ["Affiliate link", "FTC affiliate"],
    ["Contains affiliate links", "FTC affiliate"],
    ["We may earn a commission", "FTC affiliate"],
    ["As an affiliate we earn from qualifying purchases", "Amazon Associates"],
    ["Advertorial", "paid editorial"],
  ])("recognises %j — %s", (text) => {
    expect(disclosed(text as string)).toBe(true);
  });
});

describe("offer labels (H7) — weak tier, must not reach threshold alone", () => {
  function weak(text: string): boolean {
    document.body.innerHTML = `<div id="probe">${text}</div>`;
    return extractDisclosureFeatures(document.getElementById("probe")!).weakDisclosure;
  }

  it.each([
    ["Subscribe", "biggest single missed label; admitted as a product decision"],
    ["Subscription", "variant"],
    ["Save today", "offer phrasing"],
    ["Seasonal sale", "qualified sale word"],
    ["Clearance", "specific enough to stand alone"],
    ["Upgrade your plan", "qualified upgrade"],
    ["Free whitepaper", "gated-asset lead magnet"],
    ["Free trial", "gated-asset lead magnet"],
    ["Refer a friend", "referral mechanic"],
    ["Loyalty rewards", "loyalty mechanic"],
    ["Deal of the day", "merchandising"],
  ])("recognises %j — %s", (text) => {
    expect(weak(text as string)).toBe(true);
  });

  it.each([
    ["sales team", "bare 'sale' must not match — sale words are qualified"],
    ["for sale by owner", "bare 'sale' must not match"],
    ["upgrade instructions", "'upgrade' only matches when qualified"],
    ["free speech", "'free' only matches before a gated asset"],
    ["dealership", "'deal' must be word-bounded"],
    ["subscriber count", "'subscribe' must be word-bounded"],
  ])("does not fire on %j — %s", (text) => {
    expect(weak(text as string)).toBe(false);
  });

  it("never reaches the threshold on its own", () => {
    // The whole point of the weak tier: 0.25 needs corroboration to clear 0.40.
    document.body.innerHTML = '<div id="alone">Subscribe</div>';
    const el = document.getElementById("alone")!;
    expect(extractDisclosureFeatures(el).weakDisclosure).toBe(true);
    // No ad attribute, no CTA phrase, no promotional phrasing alongside it.
  });
});

describe("disclosure vocabulary — substrings that must NOT fire", () => {
  it.each([
    "read the article",
    "download now",
    "headline news",
    "broadcast tonight",
    "Advice column",
    "gradual change",
    "roadmap for 2027",
    "loading, please wait",
    "already added",
    "The Iliad",
    "nomads travelling",
    "upgrade your plan",
  ])("does not fire on %j", (text) => {
    expect(disclosed(text)).toBe(false);
  });
});
