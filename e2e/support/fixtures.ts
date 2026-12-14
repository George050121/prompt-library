import { expect, test as base } from "@playwright/test";
import { Pool } from "pg";

import {
  VIDEO_FRAME_ORIGINS,
  VIDEO_IMAGE_ORIGINS,
} from "../../src/lib/catalog/videos";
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
 * Nothing loads from YouTube or Bilibili: requests to their players and
 * thumbnail hosts (src/lib/catalog/videos.ts) get a stand-in page or image,
 * and `videoRequests` lists them. They still have to pass the policy first.
 *
 * Signed-out tests import `test` from @playwright/test instead.
 */

/** A request to a video site, and the Referer it sent, if any. */
export type VideoRequest = { url: string; referer: string | null };

// A 1×1 transparent PNG, standing in for every thumbnail.
const PIXEL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);
export const test = base.extend<
  { user: TestUser; cspViolations: string[]; videoRequests: VideoRequest[] },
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
  videoRequests: [
    async ({ context }, use) => {
      const requests: VideoRequest[] = [];
      const hosts = [...VIDEO_FRAME_ORIGINS, ...VIDEO_IMAGE_ORIGINS];
      await context.route(
        (url) => hosts.includes(url.origin),
        async (route) => {
          const request = route.request();
          requests.push({
            url: request.url(),
            referer: (await request.headerValue("referer")) ?? null,
          });
          await (VIDEO_IMAGE_ORIGINS.includes(new URL(request.url()).origin)
            ? route.fulfill({ contentType: "image/png", body: PIXEL })
            : route.fulfill({
                contentType: "text/html",
                body: `<!doctype html><html lang="en"><title>Stand-in player</title><p>Stand-in player</p></html>`,
              }));
        },
      );
      await use(requests);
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
