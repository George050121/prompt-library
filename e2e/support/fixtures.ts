import { test as base } from "@playwright/test";
import { Pool } from "pg";

import { E2E_BASE_URL, e2eDatabaseUrl } from "./settings";
import { createTestUser, type TestUser } from "./users";

export { expect } from "@playwright/test";

/**
 * Playwright's `test` for signed-in pages: every test gets a fresh user,
 * signed in in its browser. Use `user` for their name and email:
 *
 *   test("...", async ({ page, user }) => { ... });
 *
 * Signed-out tests import `test` from @playwright/test instead.
 */
export const test = base.extend<{ user: TestUser }, { db: Pool }>({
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
});
