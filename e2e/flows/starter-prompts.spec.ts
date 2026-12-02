import { promptDetails, promptText, toast } from "../support/library";
import { expect, test } from "../support/fixtures";

test("add the starter prompts to an empty library, then again from Import", async ({
  page,
}) => {
  await page.goto("/");
  const empty = page.getByRole("heading", { name: "Your library is empty" });
  await expect(empty).toBeVisible();

  await page.getByRole("button", { name: "Add starter prompts" }).click();
  await expect(
    toast(page, "Added 24 starter prompts to the Starter prompts folder."),
  ).toBeVisible();
  await expect(empty).toBeHidden();
  await expect(
    page
      .getByRole("navigation", { name: "Folders" })
      .getByRole("link", { name: /^Starter prompts/ }),
  ).toBeVisible();

  // Each one is in its topic's folder, ready to fill in.
  await page.getByRole("link", { name: "Debug an error", exact: true }).click();
  await expect(promptText(page)).toContainText("{{error}}");
  await expect(promptDetails(page)).toContainText("Coding");
  await page.getByRole("button", { name: "Copy…" }).click();
  const dialog = page.getByRole("dialog", { name: "Fill in and copy" });
  await expect(dialog.getByLabel("error")).toBeVisible();
  await expect(dialog.getByLabel("code")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // Adding them again, from the import page, skips the ones already there.
  await page.goto("/import");
  await page.getByRole("button", { name: "Add starter prompts" }).click();
  await expect(
    toast(page, "You already have all the starter prompts."),
  ).toBeVisible();
  await expect(page).toHaveURL("/");
});
