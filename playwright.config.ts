import { defineConfig, devices } from "@playwright/test";

const PORT = 3000;
const isCI = !!process.env.CI;

// End-to-end tests in e2e/. Run with `npm run test:e2e`.
//
// Locally, Playwright starts `npm run dev` (or reuses one that's already running).
// In CI it tests the production build: the workflow runs `npm run build` first and
// Playwright starts `npm run start`. Both need Postgres and the env vars from .env.example.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: isCI ? "npm run start" : "npm run dev",
    url: `http://localhost:${PORT}/sign-in`,
    reuseExistingServer: !isCI,
    timeout: 120_000,
  },
});
