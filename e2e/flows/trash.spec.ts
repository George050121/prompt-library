import { createPrompt, toast } from "../support/library";
import { expect, test } from "../support/fixtures";

test("delete a prompt and restore it from the trash", async ({ page }) => {
  await createPrompt(page, {
    title: "Old draft",
    body: "Rewrite this paragraph: {{text}}",
  });

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();

  await expect(page).toHaveURL("/");
  await expect(toast(page, "Moved “Old draft” to the trash")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Your library is empty" }),
  ).toBeVisible();

  await page.getByRole("link", { name: "Trash" }).click();
  const deleted = page.getByRole("list", { name: "Deleted prompts" });
  await expect(deleted.getByText("Old draft")).toBeVisible();
  await deleted.getByRole("button", { name: "Restore “Old draft”" }).click();

  await expect(toast(page, "Restored “Old draft”")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "The trash is empty" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "All prompts" }).first().click();
  await expect(page.getByRole("heading", { name: "Old draft" })).toBeVisible();
});
