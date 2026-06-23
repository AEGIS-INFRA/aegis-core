import { describe, it, expect } from "vitest";
import { extractDomText } from "./extractDomText";

describe("extractDomText", () => {
  it("returns text content of a simple element", () => {
    const el = document.createElement("div");
    el.textContent = "Buy Now — Sponsored";
    expect(extractDomText(el)).toBe("Buy Now — Sponsored");
  });

  it("collapses whitespace including newlines and tabs", () => {
    const el = document.createElement("div");
    el.innerHTML = "<p>Hello\n  World</p><span>\tFoo  Bar</span>";
    expect(extractDomText(el)).toBe("Hello World Foo Bar");
  });

  it("strips leading and trailing whitespace", () => {
    const el = document.createElement("div");
    el.textContent = "   Ad copy here   ";
    expect(extractDomText(el)).toBe("Ad copy here");
  });

  it("returns undefined for an empty element", () => {
    const el = document.createElement("div");
    expect(extractDomText(el)).toBeUndefined();
  });

  it("returns undefined for whitespace-only content", () => {
    const el = document.createElement("div");
    el.textContent = "   \n\t  ";
    expect(extractDomText(el)).toBeUndefined();
  });

  it("truncates text longer than 2000 characters", () => {
    const el = document.createElement("div");
    el.textContent = "x".repeat(3000);
    const result = extractDomText(el);
    expect(result).toHaveLength(2000);
  });

  it("does not truncate text at exactly 2000 characters", () => {
    const el = document.createElement("div");
    el.textContent = "x".repeat(2000);
    const result = extractDomText(el);
    expect(result).toHaveLength(2000);
  });

  it("handles nested elements by collecting all descendant text", () => {
    const el = document.createElement("div");
    // Whitespace between block elements (as in real HTML) is collapsed to a single space.
    el.innerHTML = "<h2>Sponsored</h2>\n  <p>Great deal on widgets</p>\n  <a>Shop now</a>";
    expect(extractDomText(el)).toBe("Sponsored Great deal on widgets Shop now");
  });
});
