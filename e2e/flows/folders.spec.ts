import { createPrompt, toast } from "../support/library";
import { expect, test } from "../support/fixtures";

test("create nested folders and move a prompt into one", async ({ page }) => {
  await page.goto("/");
  const folders = page.getByRole("navigation", { name: "Folders" });

  await page.getByRole("button", { name: "New folder" }).click();
  const name = page.getByRole("textbox", { name: "Name for the new folder" });
  await name.fill("Work");
  await name.press("Enter");
  await expect(toast(page, "Created folder “Work”")).toBeVisible();
  await expect(
    folders.getByRole("link", { name: "Work 0 prompts" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "More for “Work”" }).click();
  await page.getByRole("menuitem", { name: "New subfolder" }).click();
  const subfolder = page.getByRole("textbox", {
    name: "Name for the new folder in “Work”",
  });
  await subfolder.fill("Emails");
  await subfolder.press("Enter");
  await expect(
    folders.getByRole("link", { name: "Emails 0 prompts" }),
  ).toBeVisible();

  // A prompt made outside any folder, then moved into the subfolder.
  await createPrompt(page, {
    title: "Thank-you note",
    body: "Write a thank-you note to {{name}}.",
  });
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Move to folder…" }).click();
  await page
    .getByRole("dialog")
    .getByRole("option", { name: /Work \/ Emails/ })
    .click();
  await expect(toast(page, /Moved “Thank-you note”/)).toBeVisible();

  // The folder's page lists it, and the sidebar counts it.
  await folders.getByRole("link", { name: "Emails 1 prompt" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Emails" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Thank-you note" }),
  ).toBeVisible();
});
