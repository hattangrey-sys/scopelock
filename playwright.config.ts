import { defineConfig, devices } from "@playwright/test";
/** `npm run build && npm run e2e`. Uses its own database (scopelock_e2e_test) and ports 3100 and 3101. */
export default defineConfig({
  testDir: "tests/e2e", testMatch: "*.spec.ts", fullyParallel: true, workers: 4, timeout: 45_000, reporter: "list", outputDir: "test-results",
  use: { actionTimeout: 8000, baseURL: "http://localhost:3100", locale: "en-CA" },
  projects: [{ name: "desktop", use: { viewport: { width: 1280, height: 860 } } }, { name: "phone", testMatch: "workflow.spec.ts", use: { ...devices["Pixel 7"] } }],
  webServer: [{ command: "npx tsx tests/e2e/server.mts", url: "http://localhost:3100/api/health", timeout: 60_000, reuseExistingServer: false }],
});
