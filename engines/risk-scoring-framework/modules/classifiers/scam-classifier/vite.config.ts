import { resolve } from 'node:path';

import { defineConfig } from 'vite';

// Cross-origin isolation, for the benchmark: without it browsers coarsen
// performance.now() to 100 µs, which rounds most stage times to 0. Dev and
// preview only; it changes timer precision, not how fast anything runs. Every
// resource the pages load is same-origin, so require-corp blocks nothing.
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  root: 'web',
  server: { headers: isolation },
  preview: { headers: isolation },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        main: resolve(import.meta.dirname, 'web/index.html'),
        bench: resolve(import.meta.dirname, 'web/bench.html'),
      },
    },
  },
});
