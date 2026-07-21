import { defineConfig } from "vitest/config";

// The corpus scan walks 300 pages and is a reporting run, not part of the commit
// gate — it lives behind `npm run corpus:scan` so `npm run check` stays fast.
// The default config excludes it; this config includes only it.
export default defineConfig({
  test: {
    environment: "happy-dom",
    include: ["test/corpus/**/*.test.ts"],
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
});
