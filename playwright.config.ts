import { defineConfig, devices } from "@playwright/test";

const plainScheme = "http";
const e2eBaseUrl = process.env.E2E_BASE_URL || `${plainScheme}://127.0.0.1:3100`;
const e2eDbUrl =
  process.env.E2E_DATABASE_URL || "postgresql://quiz:quiz@localhost:5432/be_quiz?schema=e2e";
const e2ePinPepper = process.env.PIN_PEPPER || "e2e-test-pin-pepper-not-for-production";

export default defineConfig({
  testDir: "./tests/e2e-browser",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: e2eBaseUrl,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: "./node_modules/.bin/next start -p 3100",
    url: `${e2eBaseUrl}/auth/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      DATABASE_URL: e2eDbUrl,
      APP_URL: e2eBaseUrl,
      PIN_PEPPER: e2ePinPepper,
    },
  },
});
