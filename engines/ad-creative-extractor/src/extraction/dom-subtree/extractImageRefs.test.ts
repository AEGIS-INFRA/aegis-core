import { describe, it, expect } from "vitest";
import { extractImageRefs } from "./extractImageRefs";

describe("extractImageRefs", () => {
  it("returns src values from img elements", () => {
    const el = document.createElement("div");
    el.innerHTML = `<img src="https://cdn.example.com/ad.jpg" alt="ad">`;
    expect(extractImageRefs(el)).toEqual(["https://cdn.example.com/ad.jpg"]);
  });

  it("deduplicates repeated srcs", () => {
    const el = document.createElement("div");
    el.innerHTML = `
      <img src="https://cdn.example.com/banner.png">
      <img src="https://cdn.example.com/banner.png">
    `;
    expect(extractImageRefs(el)).toEqual(["https://cdn.example.com/banner.png"]);
  });

  it("returns multiple distinct srcs", () => {
    const el = document.createElement("div");
    el.innerHTML = `
      <img src="https://cdn.example.com/a.png">
      <img src="https://cdn.example.com/b.png">
    `;
    expect(extractImageRefs(el)).toEqual([
      "https://cdn.example.com/a.png",
      "https://cdn.example.com/b.png",
    ]);
  });

  it("filters out data: URIs", () => {
    const el = document.createElement("div");
    el.innerHTML = `<img src="data:image/png;base64,abc123">`;
    expect(extractImageRefs(el)).toBeUndefined();
  });

  it("filters out imgs with no src attribute", () => {
    const el = document.createElement("div");
    el.innerHTML = `<img alt="no src">`;
    expect(extractImageRefs(el)).toBeUndefined();
  });

  it("returns undefined when there are no imgs", () => {
    const el = document.createElement("div");
    el.textContent = "No images here";
    expect(extractImageRefs(el)).toBeUndefined();
  });

  it("collects srcs from nested descendants", () => {
    const el = document.createElement("div");
    el.innerHTML = `<section><figure><img src="/promo.jpg"></figure></section>`;
    expect(extractImageRefs(el)).toEqual(["/promo.jpg"]);
  });
});
