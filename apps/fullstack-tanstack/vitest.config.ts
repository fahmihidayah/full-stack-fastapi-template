import path from "node:path"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "json-summary"],
      reportsDirectory: "./coverage",
      include: [
        "src/features/security/**/*.ts",
        "src/features/media/storage.ts",
        "src/features/media/validation.ts",
        "src/features/posts/content.ts",
        "src/features/email/service.ts",
        "src/lib/errors.ts",
        "src/lib/url.ts",
      ],
      exclude: ["src/**/*.test.ts", "src/paraglide/**", "src/routeTree.gen.ts"],
      thresholds: {
        lines: 70,
        functions: 70,
        branches: 65,
        statements: 70,
      },
    },
  },
})
