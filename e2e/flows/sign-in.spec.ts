import { expect, test } from "../support/fixtures";

// GitHub's own sign-in page can't be tested here, so these start from the
// session GitHub sign-in leaves behind (see e2e/support/users.ts).

test("a signed-in user gets their library, and can sign out", async ({
  page,
  user,
}) => {
  await page.goto("/");

  await expect(
    page.getByRole("heading", { level: 1, name: "All prompts" }),
  ).toBeVisible();
  // A new user's library is empty, with a way to start.
  await expect(
    page.getByRole("heading", { name: "Your library is empty" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Open user menu" }).click();
  await expect(page.getByRole("menu")).toContainText(user.name);
  await expect(page.getByRole("menu")).toContainText(user.email);
  await page.getByRole("menuitem", { name: "Sign out" }).click();

  await expect(page).toHaveURL(/\/sign-in/);
  await expect(
    page.getByRole("heading", { name: "Sign in to Prompt Library" }),
  ).toBeVisible();

  // The session is gone, so the library sends them back to sign in.
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in/);
});
