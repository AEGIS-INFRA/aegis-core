/**
 * Shared rendering helpers for scan output (console tables + Markdown reports).
 */
import type { ScanDetection } from "./scan";

export const clean = (s: string) => s.replace(/\s+/g, " ").trim();
export const trunc = (s: string, n = 100) => (s.length > n ? s.slice(0, n) + "…" : s);

export const labelOf = (d: ScanDetection) =>
  clean(d.domText ?? d.accessibleText ?? "") || "—";

export const signalStr = (d: ScanDetection) =>
  d.signals
    .slice()
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .map((s) => `${s.contribution >= 0 ? "+" : "−"}${Math.abs(s.contribution).toFixed(2)} ${s.name}`)
    .join(", ") || "—";

export const mdList = (arr: string[] | undefined, max = 5) => {
  if (!arr || !arr.length) return "—";
  const shown = arr.slice(0, max).map((x) => `\`${trunc(x)}\``);
  const extra = arr.length > max ? ` _(+${arr.length - max} more)_` : "";
  return shown.join(", ") + extra;
};

/** Fixed-width console table from row objects (all values pre-stringified). */
export function consoleTable(rows: Record<string, string>[]): string {
  if (rows.length === 0) return "";
  const cols = Object.keys(rows[0]!);
  const width = (c: string) => Math.max(c.length, ...rows.map((r) => (r[c] ?? "").length));
  const line = (cells: string[]) => cols.map((c, i) => (cells[i] ?? "").padEnd(width(c))).join("  ");
  return [
    line(cols),
    cols.map((c) => "-".repeat(width(c))).join("  "),
    ...rows.map((r) => line(cols.map((c) => r[c] ?? ""))),
  ].join("\n");
}
