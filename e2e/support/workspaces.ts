import type { BrowserContext, Page } from "@playwright/test";

import { expect, test as base } from "./fixtures";
import { E2E_BASE_URL } from "./settings";
import { createTestUser } from "./users";

// Workspaces in end-to-end tests: more people, each in a browser of their
// own, and the steps to make a workspace and bring them into it.

export { expect };

export const test = base.extend<{
  /**
   * A page in a new browser, signed in as a new user with this name, or
   * signed out with null. Its browser closes after the test.
   */
  browserFor: (name: string | null) => Promise<Page>;
}>({
  // Named `provide`, not `use`, which the React hooks lint rule would take for a hook.
  browserFor: async ({ browser, db }, provide) => {
    const contexts: BrowserContext[] = [];
    await provide(async (name) => {
      const context = await browser.newContext();
      contexts.push(context);
      if (name !== null) {
        const user = await createTestUser(db, name);
        await context.addCookies([
          {
            ...user.cookie,
            url: E2E_BASE_URL,
            httpOnly: true,
            sameSite: "Lax",
          },
        ]);
      }
      return context.newPage();
    });
    await Promise.all(contexts.map((context) => context.close()));
  },
});

/** The sidebar's list of workspaces. */
export const workspaceLinks = (page: Page) =>
  page.getByRole("navigation", { name: "Workspaces" });

/** A workspace's tabs, under its name. */
export const workspaceTabs = (page: Page) =>
  page.getByRole("navigation", { name: "Workspace sections" });

/**
 * Makes a workspace from the sidebar; resolves to its ID once its Members
 * page opens, where people are invited.
 */
export async function createWorkspace(
  page: Page,
  name: string,
): Promise<string> {
  await page.goto("/");
  await page.getByRole("button", { name: "New workspace" }).click();
  await page
    .getByRole("textbox", { name: "Name for the new workspace" })
    .fill(name);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/members$/);
  return new URL(page.url()).pathname.split("/")[2]!;
}

/** Creates an invite link on the workspace's Members page; resolves to its path. */
export async function createInviteLink(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Create invite link" }).click();
  const link = page.getByRole("textbox", { name: "New invite link" });
  await expect(link).toHaveValue(/\/join\/[A-Za-z0-9_-]{43}$/);
  return new URL(await link.inputValue()).pathname;
}

/** Joins a workspace with an invite link, landing on its prompts. */
export async function joinWorkspace(
  page: Page,
  invitePath: string,
  workspaceId: string,
) {
  await page.goto(invitePath);
  await page.getByRole("button", { name: "Join workspace" }).click();
  await expect(page).toHaveURL(`/workspaces/${workspaceId}`);
}
