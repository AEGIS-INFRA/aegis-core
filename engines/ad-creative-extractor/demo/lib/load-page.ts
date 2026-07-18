/**
 * Load any saved web page into a happy-dom Window ready for the extractor.
 *
 * Supports two on-disk formats, chosen by file extension:
 *   - MHTML archives (.mhtml / .mht) — as saved by Chromium "Save as → Webpage,
 *     Single File". The text/html part is pulled out and quoted-printable is
 *     decoded; the original page URL is recovered from the snapshot headers.
 *   - Plain HTML (.html / .htm) — loaded verbatim.
 *
 * Page-specific concerns (the URL, the archive framing) live here so the runner
 * that consumes this stays generic.
 */
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { Window } from "happy-dom";

export interface LoadedPage {
  window: Window;
  /** Origin the DOM is served from — recovered from MHTML headers when present. */
  sourceUrl: string;
  /** Human-facing format label for reports. */
  format: "mhtml" | "html";
}

function decodeMhtml(raw: string): { html: string; url: string } {
  const boundary = raw.match(/boundary="?([^"\r\n]+)"?/)?.[1];
  if (!boundary) throw new Error("MHTML: no MIME boundary found");

  const segments = raw.split("--" + boundary);
  const htmlSegment = segments.find((s) => /content-type:\s*text\/html/i.test(s));
  if (!htmlSegment) throw new Error("MHTML: no text/html part found");

  // Recover the real origin so cross-origin iframe detection behaves as it did
  // on the live page. Fall back to localhost when the header is absent.
  const url =
    raw.match(/^Snapshot-Content-Location:\s*(.+)$/im)?.[1]?.trim() ??
    htmlSegment.match(/^Content-Location:\s*(.+)$/im)?.[1]?.trim() ??
    "http://localhost/";

  // Body starts after the blank line that ends the part headers.
  const blank = htmlSegment.search(/\r?\n\r?\n/);
  let body = htmlSegment.slice(blank).replace(/^\r?\n\r?\n/, "");

  // Decode quoted-printable, then re-read the raw bytes as UTF-8.
  body = body
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
  const html = Buffer.from(body, "latin1").toString("utf8");

  return { html, url };
}

export function loadPage(path: string): LoadedPage {
  const ext = extname(path).toLowerCase();

  let html: string;
  let sourceUrl: string;
  let format: LoadedPage["format"];

  if (ext === ".mhtml" || ext === ".mht") {
    const decoded = decodeMhtml(readFileSync(path, "latin1"));
    html = decoded.html;
    sourceUrl = decoded.url;
    format = "mhtml";
  } else if (ext === ".html" || ext === ".htm") {
    html = readFileSync(path, "utf8");
    sourceUrl = "http://localhost/";
    format = "html";
  } else {
    throw new Error(
      `Unsupported page format "${ext || "(none)"}" for ${path} — use .mhtml/.mht or .html/.htm`
    );
  }

  const bodyHtml = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;

  const window = new Window({
    url: sourceUrl,
    settings: {
      disableIframePageLoading: true,
      disableJavaScriptFileLoading: true,
      disableCSSFileLoading: true,
    },
  });
  window.document.body.innerHTML = bodyHtml;

  return { window, sourceUrl, format };
}
