import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    fileParallelism: false,
    exclude: ["**/node_modules/**", "**/dist/**", "**/tests/e2e-browser/**"],
    globalSetup: ["./tests/setup/globalSetup.ts"],
    env: {
      DATABASE_URL: "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=test",
    },
    coverage: {
      provider: "v8",
      reporter: ["text-summary", "lcov"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.d.ts",
        "src/app/**/{page,layout,loading,error,not-found}.tsx",
        "src/instrumentation.ts",
      ],
      thresholds: {
        lines: 60,
        statements: 59,
        functions: 49,
        branches: 58,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
