import type { Page } from "@playwright/test";

import { expectNoViolations, SIZES, useTheme } from "../support/axe";
import { CATALOG } from "../support/catalog";
import { expect, test } from "../support/fixtures";
import { createPrompt } from "../support/library";

// axe on the main signed-in pages, with a folder, a category, tags and a
// second version in the library, so lists, badges and diffs are on screen,
// and a workspace with an invite link.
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

  await page.getByRole("button", { name: "New workspace" }).click();
  const workspace = page.getByRole("textbox", {
    name: "Name for the new workspace",
  });
  await workspace.fill("Design team");
  await workspace.press("Enter");
  await expect(
    page.getByRole("heading", { level: 1, name: "Design team" }),
  ).toBeVisible();
  const workspacePath = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "Create invite link" }).click();
  await expect(page.getByText("1 invite link works right now.")).toBeVisible();

  // A workspace's prompt, whose page and history say who edited it.
  const sharedId = await createPrompt(page, {
    title: "Design review",
    body: "Review this design for {{goal}}.",
    workspaceId: workspacePath.split("/")[2],
  });

  return { id, sharedId, workspacePath };
}

for (const theme of ["light", "dark"] as const) {
  for (const size of SIZES) {
    test(`signed-in pages, ${theme} theme, ${size.name}`, async ({ page }) => {
      test.slow();
      await useTheme(page, theme);
      const { id, sharedId, workspacePath } = await fillLibrary(page);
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
        `/prompts/${sharedId}`,
        `/prompts/${sharedId}/history`,
        "/prompts/new",
        folderHref ?? "/unfiled",
        "/tags",
        "/trash",
        "/settings",
        "/import",
        workspacePath,
        // The workspace's prompts, trash, and categories and tags.
        workspacePath.replace(/\/members$/, ""),
        workspacePath.replace(/\/members$/, "/trash"),
        workspacePath.replace(/\/members$/, "/categories"),
        // An invite link that doesn't work.
        `/join/${"x".repeat(43)}`,
        // Discover: filtered, with nothing found, an entry with its text,
        // one with videos, one that's only a link, and one that's gone.
        "/discover",
        "/discover?sort=newest",
        "/discover?tag=coding&source=mattpocock-skills",
        "/discover?q=nothing+like+this",
        `/discover/${CATALOG.grillMe}`,
        `/discover/${CATALOG.tdd}`,
        `/discover/${CATALOG.pr}`,
        `/discover/${CATALOG.hidden}`,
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
