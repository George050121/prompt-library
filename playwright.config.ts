import { defineConfig, devices } from "@playwright/test";
import { config as loadEnv } from "dotenv";

import {
  E2E_BASE_URL,
  E2E_PORT,
  e2eDatabaseUrl,
  FAKE_CLAUDE_PORT,
} from "./e2e/support/settings";

// The same env files Next.js reads locally. Real env vars (as in CI) win.
loadEnv({ path: [".env.local", ".env"], quiet: true });

const isCI = !!process.env.CI;

// End-to-end tests in e2e/. Run with `npm run test:e2e`.
//
// They test a production build on port 3100, against their own database
// (prompt_library_e2e, see e2e/support/settings.ts), so they never touch your
// library or your dev server. Locally Playwright builds the app first; in CI
// the workflow has already built it. Postgres must be running.
//
// Claude is faked (e2e/support/fake-claude.mjs): the app gets a made-up API key
// and talks to the fake on port 3199 instead of the real API.
export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/support/global-setup.ts",
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: E2E_BASE_URL,
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: isCI
        ? `npx next start -p ${E2E_PORT}`
        : `npx next build && npx next start -p ${E2E_PORT}`,
      url: `${E2E_BASE_URL}/sign-in`,
      // Locally, a server you started yourself on this port (for example with
      // the command above) is reused, which saves the build.
      reuseExistingServer: !isCI,
      timeout: 300_000,
      env: serverEnv({
        DATABASE_URL: e2eDatabaseUrl(),
        BETTER_AUTH_URL: E2E_BASE_URL,
        // Not a real key: the fake Claude accepts anything.
        ANTHROPIC_API_KEY: "e2e-fake-key",
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${FAKE_CLAUDE_PORT}`,
      }),
    },
    {
      command: "node e2e/support/fake-claude.mjs",
      url: `http://127.0.0.1:${FAKE_CLAUDE_PORT}/health`,
      reuseExistingServer: !isCI,
      env: serverEnv({ FAKE_CLAUDE_PORT: String(FAKE_CLAUDE_PORT) }),
    },
  ],
});

/** The current environment with some values replaced. */
function serverEnv(overrides: Record<string, string>): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  return { ...env, ...overrides };
}
