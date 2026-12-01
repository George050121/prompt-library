import type { Page } from "@playwright/test";

import { expectNoViolations, SIZES, useTheme } from "../support/axe";
import { expect, test } from "../support/fixtures";
import { createPrompt } from "../support/library";

// axe on the main signed-in pages, with a folder, a category, tags and a
// second version in the library, so lists, badges and diffs are on screen.
// In light and dark, at phone and desktop widths.

/** Fills the new user's library through the app, at desktop width. */
async function fillLibrary(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "New folder" }).click();
  const folder = page.getByRole("textbox", { name: "Name for the new folder" });
  await folder.fill("Work");
  await folder.press("Enter");
  await page.getByRole("button", { name: "New category" }).click();
  const category = page.getByRole("textbox", {
    name: "Name for the new category",
  });
  await category.fill("Writing");
  await category.press("Enter");
  await expect(
    page.getByRole("link", { name: "Writing 0 prompts" }),
  ).toBeVisible();

  const id = await createPrompt(page, {
    title: "Follow-up email",
    body: "Write a follow-up email to {{name}} about {{topic}}.",
    folder: "Work",
    category: "Writing",
    tags: ["email", "tone"],
  });
  await page.getByRole("link", { name: "Edit" }).click();
  await page
    .getByRole("textbox", { name: "Prompt" })
    .fill(
      "Write a short, friendly follow-up email to {{name}} about {{topic}}.",
    );
  await page.getByRole("button", { name: /Save changes/ }).click();
  await expect(page).toHaveURL(`/prompts/${id}`);
  return id;
}

for (const theme of ["light", "dark"] as const) {
  for (const size of SIZES) {
    test(`signed-in pages, ${theme} theme, ${size.name}`, async ({ page }) => {
      test.slow();
      await useTheme(page, theme);
      const id = await fillLibrary(page);
      const folderHref = await page
        .getByRole("link", { name: "Work" })
        .first()
        .getAttribute("href");
      await page.setViewportSize(size);

      const pages = [
        "/",
        "/?view=list",
        `/prompts/${id}`,
        `/prompts/${id}/edit`,
        `/prompts/${id}/history`,
        `/prompts/${id}/history?view=split`,
        "/prompts/new",
        folderHref ?? "/unfiled",
        "/tags",
        "/trash",
        "/settings",
        "/import",
      ];
      for (const path of pages) {
        await page.goto(path);
        // Wait for the content, not just the loading placeholders.
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await expectNoViolations(page);
      }
    });
  }
}
