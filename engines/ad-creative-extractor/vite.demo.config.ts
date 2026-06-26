import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

// Standalone config for the browser demo. The engine itself ships via tsup
// (see build script) — this only serves demo/ for a local smoke test.
export default defineConfig({
  root: resolve(here, "demo"),
  server: {
    // Allow importing engine source (../src) and the fixture (../test) from demo/.
    fs: { allow: [here] },
    open: true,
  },
  build: {
    outDir: resolve(here, "demo-dist"),
    emptyOutDir: true,
  },
});
