import { expect, test as base } from "@playwright/test";
import { Pool } from "pg";

import { E2E_BASE_URL, e2eDatabaseUrl } from "./settings";
import { createTestUser, type TestUser } from "./users";

export { expect };

/**
 * Playwright's `test` for signed-in pages: every test gets a fresh user,
 * signed in in its browser. Use `user` for their name and email:
 *
 *   test("...", async ({ page, user }) => { ... });
 *
 * A test also fails if the page breaks the Content Security Policy (see
 * src/lib/security-headers.ts), for example by loading something from a site
 * the policy doesn't allow. A test that sets off a violation on purpose
 * empties `cspViolations` once it has checked it.
 *
 * Signed-out tests import `test` from @playwright/test instead.
 */
export const test = base.extend<
  { user: TestUser; cspViolations: string[] },
  { db: Pool }
>({
  db: [
    async ({}, use) => {
      const db = new Pool({ connectionString: e2eDatabaseUrl(), max: 2 });
      await use(db);
      await db.end();
    },
    { scope: "worker" },
  ],
  user: [
    async ({ db, context }, use) => {
      const user = await createTestUser(db);
      await context.addCookies([
        {
          ...user.cookie,
          url: E2E_BASE_URL,
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);
      await use(user);
    },
    { auto: true },
  ],
  cspViolations: [
    async ({ page }, use) => {
      const violations: string[] = [];
      // Every violation the page reports, such as "script-src-elem
      // https://example.com/a.js", with where it happened. That includes ones
      // the page catches itself, which Chrome doesn't log.
      await page.exposeFunction("reportCspViolation", (violation: string) => {
        violations.push(violation);
      });
      await page.addInitScript(() => {
        document.addEventListener("securitypolicyviolation", (event) => {
          const where = event.sourceFile
            ? ` at ${event.sourceFile}:${event.lineNumber}:${event.columnNumber}`
            : "";
          (
            window as unknown as {
              reportCspViolation: (violation: string) => void;
            }
          ).reportCspViolation(
            `${event.effectiveDirective} ${event.blockedURI}${where}`,
          );
        });
      });
      await use(violations);
      expect(violations, "Content Security Policy violations").toEqual([]);
    },
    { auto: true },
  ],
});
