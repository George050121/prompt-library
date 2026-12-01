import type { Response } from "@playwright/test";

import { secretsIn } from "../../src/lib/secret-scan";
import { createPrompt, toast } from "../support/library";
import { expect, test } from "../support/fixtures";
import { e2eDatabaseUrl } from "../support/settings";

// The security headers (src/lib/security-headers.ts), and that the app's
// secrets stay on the server however a page is used.

const SECURITY_HEADERS = [
  "content-security-policy",
  "strict-transport-security",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
  "permissions-policy",
  "cross-origin-opener-policy",
];

test("pages and API routes send the security headers", async ({ page }) => {
  const responses = [
    await page.goto("/"),
    await page.request.get("/sign-in"),
    await page.request.get("/api/export?type=json"),
  ];

  for (const response of responses) {
    const headers = response!.headers();
    for (const name of SECURITY_HEADERS) {
      expect(headers[name], `${name} on ${response!.url()}`).toBeTruthy();
    }
    expect(headers["x-powered-by"]).toBeUndefined();
  }
  expect(responses[0]!.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
});

test("the policy blocks scripts from other sites", async ({
  page,
  cspViolations,
}) => {
  await page.goto("/");
  const blocked = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener("securitypolicyviolation", (event) =>
          resolve(`${event.effectiveDirective} ${event.blockedURI}`),
        );
        const script = document.createElement("script");
        script.src = "https://example.com/injected.js";
        document.head.append(script);
      }),
  );
  expect(blocked).toBe("script-src-elem https://example.com/injected.js");
  // That violation was the point; any other would still fail the test.
  expect(cspViolations).toHaveLength(1);
  cspViolations.length = 0;
});

test("no secret reaches the browser", async ({ page }) => {
  // The app server's secrets (see playwright.config.ts): the made-up Claude
  // key, the session secret, the database URL, and any others in .env.local.
  const secrets = secretsIn({
    ...process.env,
    ANTHROPIC_API_KEY: "e2e-fake-key",
    DATABASE_URL: e2eDatabaseUrl(),
  });
  expect(secrets.map(({ name }) => name)).toEqual(
    expect.arrayContaining([
      "ANTHROPIC_API_KEY",
      "BETTER_AUTH_SECRET",
      "DATABASE_URL",
    ]),
  );

  // Every response the browser gets, headers and body. A response with no
  // body to read (a redirect) still has its headers checked.
  const leaks: string[] = [];
  const checks: Promise<void>[] = [];
  const check = async (response: Response) => {
    const body = await response.body().catch(() => Buffer.alloc(0));
    const headers = await response.allHeaders().catch(() => response.headers());
    const text = JSON.stringify(headers) + body.toString();
    for (const { name, value } of secrets) {
      if (text.includes(value)) leaks.push(`${name} in ${response.url()}`);
    }
  };
  const onResponse = (response: Response) => {
    checks.push(check(response));
  };
  page.on("response", onResponse);

  // Pages that use the server's secrets: signing in, the database, and Claude.
  await page.goto("/");
  await createPrompt(page, {
    title: "Release notes",
    body: "Write release notes from these commits: {{commits}}",
  });
  await page.getByRole("button", { name: "Optimize" }).click();
  await page
    .getByRole("dialog", { name: "Optimize this prompt" })
    .getByRole("button", { name: "Optimize" })
    .click();
  await page.getByRole("button", { name: "Accept" }).click();
  await expect(toast(page, "Saved as version 2.")).toBeVisible();
  await page.goto("/settings");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Stop before waiting, so a late prefetch can't start a check after the
  // test has ended.
  page.off("response", onResponse);
  await Promise.all(checks);
  expect(checks.length).toBeGreaterThan(10);
  expect(leaks).toEqual([]);
});
