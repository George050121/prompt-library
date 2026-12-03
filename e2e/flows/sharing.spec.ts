import type { Page } from "@playwright/test";

import { SIZES } from "../support/axe";
import {
  createPrompt,
  promptDetails,
  promptText,
  toast,
} from "../support/library";
import {
  createInviteLink,
  createWorkspace,
  expect,
  joinWorkspace,
  test,
  workspaceLinks,
  workspaceTabs,
} from "../support/workspaces";

// Sharing in the app (PRO-51): moving prompts and folders into a workspace,
// and finding them there. Each test's own user, Test User, makes the
// workspace; Grace Teammate joins it in a browser of her own.

/** The card for a prompt in a list of prompts. */
const card = (page: Page, title: string) =>
  page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: title }) });

/** A workspace's folders, under it in the sidebar. */
const workspaceFolders = (page: Page, workspace: string) =>
  workspaceLinks(page).getByRole("list", { name: `Folders in ${workspace}` });

const PHONE = SIZES.find((size) => size.name === "phone")!;

test("someone shares a prompt and a folder, and a teammate finds and edits them", async ({
  page,
  browserFor,
}) => {
  const workspaceId = await createWorkspace(page, "Design team");
  const invitePath = await createInviteLink(page);
  const theirs = await browserFor("Grace Teammate");
  await joinWorkspace(theirs, invitePath, workspaceId);

  // Share a prompt with Move to…, by keyboard: Move to… says who will see it
  // before it moves.
  const promptId = await createPrompt(page, {
    title: "Quarterly roadmap",
    body: "Draft a roadmap for {{quarter}}.",
  });
  await page.goto("/");
  await card(page, "Quarterly roadmap")
    .getByRole("button", { name: "More for “Quarterly roadmap”" })
    .click();
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  const picker = page.getByRole("dialog", {
    name: "Move “Quarterly roadmap” to…",
  });
  await expect(picker.getByRole("group")).toHaveText([
    /^Your library/,
    /^Design team2 members/,
  ]);
  await picker.getByRole("combobox", { name: "Search folders" }).fill("design");
  await expect(picker.getByRole("option")).toHaveText([/^Unfiled/]);
  await page.keyboard.press("Enter");
  const ask = page.getByRole("dialog", { name: "Share with Design team?" });
  await expect(ask).toContainText(
    "Everyone in Design team will be able to see, change and use it: you and Grace Teammate.",
  );
  await expect(
    ask.getByRole("button", { name: "Share with Design team" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(
    toast(page, "Moved “Quarterly roadmap” to Unfiled in Design team."),
  ).toBeVisible();

  // Share a folder, with the prompt in it, from the sidebar.
  await page.getByRole("button", { name: "New folder" }).click();
  const folderName = page.getByRole("textbox", {
    name: "Name for the new folder",
  });
  await folderName.fill("Briefs");
  await folderName.press("Enter");
  await expect(toast(page, "Created folder “Briefs”")).toBeVisible();
  await createPrompt(page, {
    title: "Launch brief",
    body: "Write a launch brief for {{product}}.",
    folder: "Briefs",
  });
  await page.getByRole("button", { name: "More for “Briefs”" }).click();
  await page.getByRole("menuitem", { name: "Move to…" }).click();
  await page
    .getByRole("dialog", { name: "Move “Briefs” to…" })
    .getByRole("group", { name: "Design team, 2 members" })
    .getByRole("option", { name: /Top level/ })
    .click();
  await page
    .getByRole("dialog", { name: "Share with Design team?" })
    .getByRole("button", { name: "Share with Design team" })
    .click();
  await expect(
    toast(page, "Moved “Briefs” to the top level in Design team."),
  ).toBeVisible();
  await expect(
    workspaceFolders(page, "Design team").getByRole("link", {
      name: "Briefs 1 prompt",
    }),
  ).toBeVisible();

  // The teammate sees the folder in their sidebar on their next page load.
  await theirs.goto("/");
  await expect(
    workspaceFolders(theirs, "Design team").getByRole("link", {
      name: "Briefs 1 prompt",
    }),
  ).toBeVisible();

  // The search box finds shared prompts, labelled with their workspace.
  const search = theirs.getByRole("searchbox", { name: "Search prompts" });
  await search.fill("roadmap");
  await search.press("Enter");
  await expect(theirs).toHaveURL("/?q=roadmap");
  const result = card(theirs, "Quarterly roadmap");
  await expect(result).toContainText("Workspace: Design team");

  // So does the command palette, with the folder too.
  await theirs.keyboard.press("ControlOrMeta+K");
  const palette = theirs.getByRole("dialog");
  await palette
    .getByRole("combobox", { name: "Search prompts, folders and actions" })
    .fill("brief");
  await expect(
    palette.getByRole("option", { name: /Launch brief/ }),
  ).toContainText("Design team · Briefs");
  await expect(palette.getByRole("option", { name: /^Briefs/ })).toContainText(
    "Design team",
  );
  await theirs.keyboard.press("Escape");

  // The teammate opens the shared prompt, sees where it is, and edits it.
  await result.getByRole("link", { name: "Quarterly roadmap" }).click();
  await expect(theirs).toHaveURL(`/prompts/${promptId}`);
  await expect(promptDetails(theirs)).toContainText("WorkspaceDesign team");
  await theirs.getByRole("link", { name: "Edit" }).click();
  await theirs
    .getByRole("textbox", { name: "Prompt" })
    .fill("Draft a one-page roadmap for {{quarter}}.");
  await theirs.getByRole("button", { name: /Save changes/ }).click();
  await expect(theirs).toHaveURL(`/prompts/${promptId}`);

  // The first person sees the edit, and who made it (PRO-52).
  await page.goto(`/prompts/${promptId}`);
  await expect(promptText(page)).toContainText(
    "Draft a one-page roadmap for {{quarter}}.",
  );
  // "GT": her initials, as she has no GitHub picture here.
  await expect(promptDetails(page)).toContainText(
    "Last edited byGTGrace Teammate",
  );

  // History says who made each version.
  await promptDetails(page).getByRole("link", { name: "View history" }).click();
  const versions = page.getByRole("navigation", { name: "2 versions" });
  await expect(versions.getByRole("link")).toHaveText([
    /Version 2Current.*Edited by Grace Teammate · /,
    /Version 1.*Created by Test User · /,
  ]);
  await expect(page.getByRole("region", { name: /^Version 2/ })).toContainText(
    "Edited by Grace Teammate ·",
  );
});

test("a workspace has its own prompts, trash, and categories, at phone width", async ({
  page,
}) => {
  const workspaceId = await createWorkspace(page, "Research");
  await page.setViewportSize(PHONE);

  // A new prompt from the workspace's page goes in the workspace.
  await workspaceTabs(page).getByRole("link", { name: "Prompts" }).click();
  await expect(
    page.getByRole("heading", { name: "Nothing in Research yet" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "New prompt" }).first().click();
  await expect(
    page.getByText("In Research: everyone there can see, change and use it."),
  ).toBeVisible();
  await page.getByRole("textbox", { name: "Title" }).fill("Interview guide");
  await page
    .getByRole("textbox", { name: "Prompt" })
    .fill("Write interview questions about {{topic}}.");
  await page.getByRole("button", { name: /Create prompt/ }).click();
  await expect(promptDetails(page)).toContainText("WorkspaceResearch");
  await expect(promptDetails(page)).toContainText("Last edited byTUTest User");

  // The workspace lists it, with the same search as your own library.
  await page.goto(`/workspaces/${workspaceId}`);
  const search = page.getByRole("searchbox", { name: "Search prompts" });
  await search.fill("interview");
  await search.press("Enter");
  await expect(page).toHaveURL(`/workspaces/${workspaceId}?q=interview`);
  await expect(card(page, "Interview guide")).toBeVisible();

  // The sidebar, a sheet at this width, has the workspace.
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  await expect(
    workspaceLinks(page).getByRole("link", { name: "Research" }),
  ).toHaveAttribute("aria-current", "page");
  await page.keyboard.press("Escape");

  // Deleted, it goes to the workspace's trash, not the user's own.
  await card(page, "Interview guide").getByRole("link").first().click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Delete…" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Delete" })
    .click();
  await expect(page).toHaveURL(`/workspaces/${workspaceId}`);
  await page.goto("/trash");
  await expect(
    page.getByRole("heading", { name: "The trash is empty" }),
  ).toBeVisible();
  await page.goto(`/workspaces/${workspaceId}/trash`);
  const deleted = page.getByRole("list", { name: "Deleted prompts" });
  await deleted
    .getByRole("button", { name: "Restore “Interview guide”" })
    .click();
  await expect(toast(page, "Restored “Interview guide”")).toBeVisible();

  // Its categories are its own.
  await workspaceTabs(page)
    .getByRole("link", { name: "Categories and tags" })
    .click();
  await page.getByRole("button", { name: "New category" }).click();
  const category = page.getByRole("textbox", {
    name: "Name for the new category",
  });
  await category.fill("Interviews");
  await category.press("Enter");
  await expect(toast(page, "Created category “Interviews”")).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Categories" })
      .getByRole("link", { name: "Interviews" }),
  ).toBeVisible();
});
