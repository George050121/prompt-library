import { expect, type Page } from "@playwright/test";

export type NewPrompt = {
  title: string;
  body: string;
  /** A folder's path as the form lists it, such as "Work / Emails". */
  folder?: string;
  category?: string;
  tags?: string[];
  /** The workspace to make it in, rather than the user's own library. */
  workspaceId?: string;
};

/**
 * Creates a prompt through the New prompt form, the way a person would, and
 * leaves the browser on its page. Returns its ID.
 */
export async function createPrompt(page: Page, prompt: NewPrompt) {
  await page.goto(
    prompt.workspaceId
      ? `/prompts/new?workspace=${prompt.workspaceId}`
      : "/prompts/new",
  );
  await page.getByRole("textbox", { name: "Title" }).fill(prompt.title);
  await page.getByRole("textbox", { name: "Prompt" }).fill(prompt.body);
  if (prompt.folder) {
    await page
      .getByRole("combobox", { name: "Folder" })
      .selectOption({ label: prompt.folder });
  }
  if (prompt.category) {
    await page
      .getByRole("combobox", { name: "Category" })
      .selectOption({ label: prompt.category });
  }
  for (const tag of prompt.tags ?? []) {
    const tags = page.getByRole("combobox", { name: "Tags" });
    await tags.fill(tag);
    await tags.press("Enter");
  }
  await page.getByRole("button", { name: /Create prompt/ }).click();

  await expect(page).toHaveURL(/\/prompts\/(?!new\b)[^/?]+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: prompt.title }),
  ).toBeVisible();
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

/** A toast with this text. */
export const toast = (page: Page, text: string | RegExp) =>
  page.locator("[data-sonner-toast]").filter({ hasText: text });

/**
 * The prompt's text on its page. Find text there rather than anywhere on the
 * page: the page you came from can still be in the document, hidden.
 */
export const promptText = (page: Page) =>
  page.getByRole("region", { name: "Prompt text" });

/** The Details box on a prompt's page: folder, dates, versions, uses. */
export const promptDetails = (page: Page) =>
  page.getByRole("region", { name: "Details" });
