import { describe, it, expect } from "vitest";
import { extractLinkUrls } from "./extractLinkUrls";

describe("extractLinkUrls", () => {
  it("returns hrefs from anchor elements", () => {
    const el = document.createElement("div");
    el.innerHTML = `<a href="https://example.com/ad">Click</a>`;
    expect(extractLinkUrls(el)).toEqual(["https://example.com/ad"]);
  });

  it("deduplicates repeated hrefs", () => {
    const el = document.createElement("div");
    el.innerHTML = `
      <a href="https://example.com/ad">Click</a>
      <a href="https://example.com/ad">Buy Now</a>
    `;
    expect(extractLinkUrls(el)).toEqual(["https://example.com/ad"]);
  });

  it("returns multiple distinct hrefs", () => {
    const el = document.createElement("div");
    el.innerHTML = `
      <a href="https://example.com/a">A</a>
      <a href="https://example.com/b">B</a>
    `;
    expect(extractLinkUrls(el)).toEqual([
      "https://example.com/a",
      "https://example.com/b",
    ]);
  });

  it("filters out fragment-only hrefs", () => {
    const el = document.createElement("div");
    el.innerHTML = `<a href="#section">Jump</a>`;
    expect(extractLinkUrls(el)).toBeUndefined();
  });

  it("filters out javascript: hrefs", () => {
    const el = document.createElement("div");
    el.innerHTML = `<a href="javascript:void(0)">Click</a>`;
    expect(extractLinkUrls(el)).toBeUndefined();
  });

  it("filters out anchors with no href attribute", () => {
    const el = document.createElement("div");
    el.innerHTML = `<a>No href</a>`;
    expect(extractLinkUrls(el)).toBeUndefined();
  });

  it("returns undefined when there are no anchors", () => {
    const el = document.createElement("div");
    el.textContent = "No links here";
    expect(extractLinkUrls(el)).toBeUndefined();
  });

  it("collects hrefs from nested descendants", () => {
    const el = document.createElement("div");
    el.innerHTML = `<section><p><a href="/landing">Shop</a></p></section>`;
    expect(extractLinkUrls(el)).toEqual(["/landing"]);
  });
});
