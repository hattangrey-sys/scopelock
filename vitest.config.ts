import { defineConfig } from "vitest/config";
import path from "node:path";
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src"), "server-only": path.resolve(__dirname, "tests/empty.ts") } },
  test: { include: ["tests/**/*.test.ts"], globalSetup: "tests/setup-db.ts", testTimeout: 20_000, env: {
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://scopelock_app:dev_app_pw@localhost:5432/scopelock_test",
    APP_SECRET: "test-secret-test-secret-test-secret-1234", APP_URL: "http://localhost:3000", ANTHROPIC_API_KEY: "",
  } },
});
