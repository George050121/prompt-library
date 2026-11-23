import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { config as loadEnv } from "dotenv";
import { defineConfig } from "vitest/config";

loadEnv({ path: [".env.local", ".env"], quiet: true });

// Database tests use their own database on the same server, named after the dev
// one with "_test" added (prompt_library_test), so they never touch your data.
// Set TEST_DATABASE_URL to use a different one.
function testDatabaseUrl() {
  if (process.env.TEST_DATABASE_URL) return process.env.TEST_DATABASE_URL;
  if (!process.env.DATABASE_URL) return undefined;
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${url.pathname.replace(/^\//, "") || "postgres"}_test`;
  return url.toString();
}
const TEST_DATABASE_URL = testDatabaseUrl();
if (TEST_DATABASE_URL) process.env.TEST_DATABASE_URL = TEST_DATABASE_URL;

// Two groups of tests, both run by `npm test`:
// - unit: src/**/*.test.ts[x] in jsdom. No database needed.
// - db:   src/**/*.db.test.ts in Node against the test database (Postgres must be
//         running: `npm run db:start`). It's created and migrated automatically.
// Playwright end-to-end tests live in e2e/ and run with `npm run test:e2e`.
// Vitest can't render async Server Components; cover those with end-to-end tests.
export default defineConfig({
  plugins: [react()],
  // Resolve the `@/` import alias from tsconfig.json (built into Vite 8).
  resolve: { tsconfigPaths: true },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: ["src/**/*.db.test.ts"],
          setupFiles: ["./vitest.setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          environment: "node",
          include: ["src/**/*.db.test.ts"],
          globalSetup: ["./vitest.db-setup.ts"],
          env: { DATABASE_URL: TEST_DATABASE_URL },
          // `server-only` throws outside Next.js. Point it at its empty module.
          alias: {
            "server-only": fileURLToPath(
              new URL("./node_modules/server-only/empty.js", import.meta.url),
            ),
          },
          // The files share one database, so run them one at a time.
          fileParallelism: false,
        },
      },
    ],
  },
});
