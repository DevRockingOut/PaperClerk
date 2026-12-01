import { defineConfig } from "vitest/config";

// Only pure helpers are tested, so no DOM or Vite plugins are needed.
export default defineConfig({
  test: { include: ["test/**/*.test.ts"] },
});
