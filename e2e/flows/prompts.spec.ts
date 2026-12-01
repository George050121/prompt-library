import {
  createPrompt,
  promptDetails,
  promptText,
  toast,
} from "../support/library";
import { expect, test } from "../support/fixtures";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("create, edit and copy a prompt with variables", async ({ page }) => {
  const id = await createPrompt(page, {
    title: "Follow-up email",
    body: "Write a follow-up email to {{name}} about {{topic}}.",
  });
  await expect(toast(page, "Created “Follow-up email”")).toBeVisible();
  await expect(promptText(page)).toHaveText(
    "Write a follow-up email to {{name}} about {{topic}}.",
  );

  // Edit it: the change is saved as a second version, with its note.
  await page.getByRole("link", { name: "Edit" }).click();
  await page
    .getByRole("textbox", { name: "Prompt" })
    .fill("Write a short follow-up email to {{name}} about {{topic}}.");
  await page
    .getByRole("textbox", { name: "What changed? (optional)" })
    .fill("Shorter");
  await page.getByRole("button", { name: /Save changes/ }).click();

  await expect(page).toHaveURL(`/prompts/${id}`);
  await expect(toast(page, "Saved “Follow-up email”")).toBeVisible();
  await expect(promptText(page)).toHaveText(
    "Write a short follow-up email to {{name}} about {{topic}}.",
  );
  await expect(promptDetails(page)).toContainText("2 versions");

  // Copy it: a prompt with variables asks for them first.
  await page.getByRole("button", { name: "Copy…" }).click();
  const dialog = page.getByRole("dialog", { name: "Fill in and copy" });
  await dialog.getByLabel("name").fill("Ada");
  await dialog.getByLabel("topic").fill("the launch");
  await expect(dialog.getByRole("region", { name: "Preview" })).toHaveText(
    "Write a short follow-up email to Ada about the launch.",
  );
  await dialog.getByRole("button", { name: /Copy filled-in prompt/ }).click();

  await expect(toast(page, "Copied “Follow-up email”")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "Write a short follow-up email to Ada about the launch.",
  );
});
