import { ROLE_LINE } from "../support/fake-claude-answer.mjs";
import {
  createPrompt,
  promptDetails,
  promptText,
  toast,
} from "../support/library";
import { expect, test } from "../support/fixtures";

// Claude is faked (e2e/support/fake-claude.mjs): it adds a role line to the
// top of the prompt and keeps the rest.

test("optimize a prompt and accept the result", async ({ page }) => {
  const id = await createPrompt(page, {
    title: "Meeting summary",
    body: "Summarize these meeting notes: {{notes}}",
  });

  await page.getByRole("button", { name: "Optimize" }).click();
  const dialog = page.getByRole("dialog", { name: "Optimize this prompt" });
  // Each goal is a card around a visually hidden radio, so click the card.
  const goal = dialog.getByRole("radio", { name: "More structured" });
  await dialog
    .locator("label")
    .filter({ has: page.getByRole("radio", { name: "More structured" }) })
    .click();
  await expect(goal).toBeChecked();
  await dialog.getByRole("button", { name: "Optimize" }).click();

  // The suggestion, with what changed and why, before anything is saved.
  await expect(page).toHaveURL(new RegExp(`/prompts/${id}/optimizations/`));
  await expect(
    page.getByRole("heading", { level: 1, name: "Optimized prompt" }),
  ).toBeVisible();
  await expect(page.getByText("Added a role at the top.")).toBeVisible();
  await expect(
    page.getByText("A role sets the tone and focus of the answer."),
  ).toBeVisible();

  await page.getByRole("button", { name: "Accept" }).click();

  await expect(page).toHaveURL(`/prompts/${id}`);
  await expect(toast(page, "Saved as version 2.")).toBeVisible();
  await expect(promptText(page)).toHaveText(
    `${ROLE_LINE}\n\nSummarize these meeting notes: {{notes}}`,
  );
  await expect(promptDetails(page)).toContainText("2 versions");
});
