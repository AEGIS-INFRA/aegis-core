import { defineConfig, configDefaults } from "vitest/config";

export default defineConfig({
  test: {
    environment: "happy-dom",
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
    // Spread the defaults — overriding `exclude` outright would drop
    // node_modules/dist from the ignore list and make vitest walk them.
    // The corpus scan is a 300-page reporting run behind `npm run corpus:scan`,
    // not part of the commit gate. See vitest.corpus.config.ts.
    exclude: [...configDefaults.exclude, "test/corpus/**"],
  },
});
