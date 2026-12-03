import { createPrompt, promptDetails, promptText } from "../support/library";
import { expect, test } from "../support/fixtures";

test("restore an older version", async ({ page }) => {
  const id = await createPrompt(page, {
    title: "Product names",
    body: "Brainstorm 10 names for {{product}}.",
  });
  await page.getByRole("link", { name: "Edit" }).click();
  await page
    .getByRole("textbox", { name: "Prompt" })
    .fill("Brainstorm 20 names for {{product}}, in three styles.");
  await page.getByRole("button", { name: /Save changes/ }).click();
  await expect(promptDetails(page)).toContainText("2 versions");
  // In your own library, it doesn't say who edited it: it's always you.
  await expect(promptDetails(page)).not.toContainText("Last edited by");

  await page.getByRole("link", { name: "View history" }).click();
  await expect(
    page.getByRole("navigation", { name: "2 versions" }),
  ).not.toContainText(" by ");
  await page.getByRole("link", { name: /^Version 1/ }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: "Version 1" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Restore this version" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Restore" })
    .click();

  // Restoring adds a new version with the old text; nothing is lost.
  await expect(page.getByRole("heading", { name: "3 versions" })).toBeVisible();
  await page.goto(`/prompts/${id}`);
  await expect(promptText(page)).toHaveText(
    "Brainstorm 10 names for {{product}}.",
  );
  await expect(promptDetails(page)).toContainText("3 versions");
});
