import { createPrompt } from "../support/library";
import { expect, test } from "../support/fixtures";

test("categorize and tag a prompt, then find it with filters and search", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New category" }).click();
  const name = page.getByRole("textbox", { name: "Name for the new category" });
  await name.fill("Writing");
  await name.press("Enter");
  await expect(
    page
      .getByRole("navigation", { name: "Categories" })
      .getByRole("link", { name: "Writing 0 prompts" }),
  ).toBeVisible();

  await createPrompt(page, {
    title: "Release notes",
    body: "Turn this changelog into release notes: {{changelog}}",
    category: "Writing",
    tags: ["release", "summary"],
  });
  await expect(page.getByRole("link", { name: "#release" })).toBeVisible();
  // Another prompt, which the filters and search should leave out.
  await createPrompt(page, {
    title: "Bug report",
    body: "Write a bug report for {{issue}}.",
    tags: ["bugs"],
  });

  const filters = page.getByRole("group", { name: "Filters" });
  const releaseNotes = page.getByRole("heading", { name: "Release notes" });
  const bugReport = page.getByRole("heading", { name: "Bug report" });

  // By category.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "2 prompts" })).toBeVisible();
  await filters.getByRole("button", { name: "Category" }).click();
  await page.getByRole("menuitemradio", { name: "Writing" }).click();
  await expect(
    page.getByRole("heading", { name: "1 matching prompt" }),
  ).toBeVisible();
  await expect(releaseNotes).toBeVisible();
  await expect(bugReport).toBeHidden();

  // By tag.
  await filters.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("heading", { name: "2 prompts" })).toBeVisible();
  await filters.getByRole("button", { name: "Tags" }).click();
  await page.getByRole("menuitemcheckbox", { name: "#bugs" }).click();
  await page.keyboard.press("Escape");
  await expect(bugReport).toBeVisible();
  await expect(releaseNotes).toBeHidden();

  // By searching for a word in the prompt's text.
  await page.goto("/");
  const search = page.getByRole("searchbox", { name: "Search prompts" });
  await search.fill("changelog");
  await search.press("Enter");
  await expect(
    page.getByRole("heading", { name: "1 matching prompt" }),
  ).toBeVisible();
  await expect(releaseNotes).toBeVisible();
  await expect(bugReport).toBeHidden();

  await search.fill("spreadsheet");
  await search.press("Enter");
  await expect(
    page.getByRole("heading", { name: "No prompts match “spreadsheet”" }),
  ).toBeVisible();
});
