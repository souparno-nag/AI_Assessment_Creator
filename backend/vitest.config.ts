import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    exclude: ["node_modules", "dist"],
    // mongodb-memory-server can take a while to boot (or download its binary on first run)
    hookTimeout: 60_000
  }
});
