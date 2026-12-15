import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    env: {
      BETTER_AUTH_SECRET: "test-secret-for-vitest-only-min-32-chars-long",
      SETTINGS_ENCRYPTION_KEY: "test-encryption-key-for-vitest-only-32ch",
      NODE_ENV: "test",
    },
  },
});
