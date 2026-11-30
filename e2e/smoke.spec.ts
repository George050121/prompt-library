import { expect, test } from "@playwright/test";

// Smoke tests that need no signed-in user. Signed-in flows come with the
// end-to-end test suite in PRO-41.

test("the sign-in page loads", async ({ page }) => {
  await page.goto("/sign-in");

  await expect(page).toHaveTitle("Sign in · Prompt Library");
  await expect(
    page.getByRole("heading", { name: "Sign in to Prompt Library" }),
  ).toBeVisible();
  // The button starts disabled while the session check streams in, then enables.
  await expect(
    page.getByRole("button", { name: "Continue with GitHub" }),
  ).toBeEnabled();
});

test("signed-out visitors are sent to sign-in and their destination is kept", async ({
  page,
}) => {
  await page.goto("/favorites");

  await expect(page).toHaveURL(/\/sign-in\?callbackURL=%2Ffavorites$/);
  await expect(
    page.getByRole("heading", { name: "Sign in to Prompt Library" }),
  ).toBeVisible();
});

test("an address that isn't a page shows the not-found page, with a way back", async ({
  page,
}) => {
  // Under /sign-in, so the proxy lets a signed-out visitor through to it.
  const response = await page.goto("/sign-in/no-such-page");

  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle("Page not found · Prompt Library");
  await expect(
    page.getByRole("heading", { level: 1, name: "Page not found" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "All prompts" })).toHaveAttribute(
    "href",
    "/",
  );
});
