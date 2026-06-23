import { describe, it, expect, beforeEach } from "vitest";

describe("browser test environment", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("can mount HTML and query elements", () => {
    document.body.innerHTML = `
      <div class="ad-slot" data-sponsored="true">
        <p>Buy now</p>
        <a href="https://example.com">Shop</a>
      </div>
    `;

    const slot = document.querySelector(".ad-slot");
    expect(slot).not.toBeNull();
    expect(slot?.getAttribute("data-sponsored")).toBe("true");
  });

  it("can read text content from nested elements", () => {
    document.body.innerHTML = `<div id="ad"><span>Sponsored</span></div>`;

    const text = document.querySelector("#ad")?.textContent?.trim();
    expect(text).toBe("Sponsored");
  });

  it("can query anchor hrefs", () => {
    document.body.innerHTML = `<a href="https://example.com/landing">Click here</a>`;

    const anchor = document.querySelector("a");
    expect(anchor?.href).toBe("https://example.com/landing");
  });

  it("can detect iframes", () => {
    // Use about:blank — happy-dom tries to load real URLs which causes network errors.
    // The src attribute value is validated against the raw HTML string instead.
    const rawSrc = "https://ads.example.com/slot";
    document.body.innerHTML = `
      <iframe src="about:blank" data-original-src="${rawSrc}" width="300" height="250"></iframe>
    `;

    const iframe = document.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("data-original-src")).toBe(rawSrc);
    expect(iframe?.width).toBe("300");
  });
});
