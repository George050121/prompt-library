import type { Page } from "@playwright/test";

import { toast } from "../support/library";
import {
  createInviteLink,
  createWorkspace,
  expect,
  joinWorkspace,
  test,
  workspaceLinks,
  workspaceTabs,
} from "../support/workspaces";

// Workspaces (PRO-49): an admin makes one and invites a teammate, who joins
// by link. Each test's own user is the admin; teammates and outsiders are
// more test users, each in a browser of their own.

const memberList = (page: Page) =>
  page.getByRole("region", { name: "Members" });
const members = (page: Page) => memberList(page).getByRole("listitem");

test("an admin invites a teammate, who joins by link", async ({
  page,
  browserFor,
}) => {
  const workspaceId = await createWorkspace(page, "Design team");
  await expect(
    workspaceLinks(page).getByRole("link", { name: "Design team" }),
  ).toBeVisible();
  await expect(
    workspaceTabs(page).getByRole("link", { name: "Members" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("1 member · You’re an admin")).toBeVisible();
  const invitePath = await createInviteLink(page);
  await expect(page.getByText("1 invite link works right now.")).toBeVisible();

  const theirs = await browserFor("Grace Teammate");
  await theirs.goto(invitePath);
  await expect(
    theirs.getByRole("heading", { name: "Join “Design team”" }),
  ).toBeVisible();
  await expect(theirs.getByText("Test User invited you")).toBeVisible();
  await theirs.getByRole("button", { name: "Join workspace" }).click();

  // They land on its prompts, with its other pages in tabs.
  await expect(theirs).toHaveURL(`/workspaces/${workspaceId}`);
  await expect(toast(theirs, "You joined “Design team”")).toBeVisible();
  await expect(theirs.getByText("2 members · You’re a member")).toBeVisible();
  await expect(
    workspaceLinks(theirs).getByRole("link", { name: "Design team" }),
  ).toHaveAttribute("aria-current", "page");
  await workspaceTabs(theirs).getByRole("link", { name: "Members" }).click();
  await expect(members(theirs)).toHaveText([
    /Test User\s*Admin/,
    /Grace Teammate \(you\)\s*Member/,
  ]);
  await expect(
    workspaceLinks(theirs).getByRole("link", { name: "Design team" }),
  ).toBeVisible();
  // Members don't manage the workspace.
  await expect(
    theirs.getByRole("heading", { name: "Invite people" }),
  ).toBeHidden();
  await expect(
    memberList(theirs).getByRole("button", { name: /^More for/ }),
  ).toHaveCount(0);

  // Opening the link again just says they're in.
  await theirs.goto(invitePath);
  await expect(
    theirs.getByRole("heading", { name: "You’re already in “Design team”" }),
  ).toBeVisible();

  // The admin sees them too.
  await page.reload();
  await expect(members(page)).toHaveText([
    /Test User \(you\)\s*Admin/,
    /Grace Teammate\s*Member/,
  ]);
});

test("roles: the last admin stays, and removed members lose access at once", async ({
  page,
  browserFor,
}) => {
  const workspaceId = await createWorkspace(page, "Research");
  const invitePath = await createInviteLink(page);
  const theirs = await browserFor("Grace Teammate");
  await joinWorkspace(theirs, invitePath, workspaceId);

  // The only admin can't leave.
  await page.reload();
  await expect(page.getByText("You’re its only admin.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Leave workspace" }),
  ).toBeDisabled();

  // Make the teammate an admin, then back.
  await page.getByRole("button", { name: "More for Grace Teammate" }).click();
  await page.getByRole("menuitem", { name: "Make admin" }).click();
  await expect(toast(page, "Grace Teammate is an admin now.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Leave workspace" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "More for Grace Teammate" }).click();
  await page.getByRole("menuitem", { name: "Make member" }).click();
  await expect(
    toast(page, "Grace Teammate is a member now, not an admin."),
  ).toBeVisible();

  // Remove them.
  await page.getByRole("button", { name: "More for Grace Teammate" }).click();
  await page.getByRole("menuitem", { name: "Remove from workspace" }).click();
  const dialog = page.getByRole("alertdialog", {
    name: "Remove Grace Teammate?",
  });
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(toast(page, "Removed Grace Teammate.")).toBeVisible();
  await expect(members(page)).toHaveCount(1);

  await theirs.reload();
  await expect(
    theirs.getByRole("heading", { name: "We couldn’t find that" }),
  ).toBeVisible();
  await expect(workspaceLinks(theirs)).toBeHidden();
});

test("outsiders can't see a workspace, and unusable links say why", async ({
  page,
  browserFor,
  db,
}) => {
  const workspaceId = await createWorkspace(page, "Marketing");
  const turnedOff = await createInviteLink(page);
  await page.getByRole("button", { name: "Turn off links" }).click();
  await page
    .getByRole("alertdialog", { name: "Turn off invite links?" })
    .getByRole("button", { name: "Turn off links" })
    .click();
  await expect(
    toast(page, "Turned off 1 invite link. Nobody new can join with it."),
  ).toBeVisible();
  await expect(page.getByText("No invite links work right now.")).toBeVisible();

  const expired = await createInviteLink(page);
  await db.query(
    `UPDATE "WorkspaceInvite" SET "expiresAt" = now() - interval '1 minute'
     WHERE "workspaceId" = $1 AND "revokedAt" IS NULL`,
    [workspaceId],
  );

  const outsider = await browserFor("Linus");
  await outsider.goto(`/workspaces/${workspaceId}`);
  await expect(
    outsider.getByRole("heading", { name: "We couldn’t find that" }),
  ).toBeVisible();

  await outsider.goto(turnedOff);
  await expect(
    outsider.getByRole("heading", { name: "This invite link was turned off" }),
  ).toBeVisible();
  await outsider.goto(expired);
  await expect(
    outsider.getByRole("heading", { name: "This invite link has expired" }),
  ).toBeVisible();
  await outsider.goto(`/join/${"x".repeat(43)}`);
  await expect(
    outsider.getByRole("heading", { name: "This invite link doesn’t work" }),
  ).toBeVisible();
  await expect(
    outsider.getByRole("button", { name: "Join workspace" }),
  ).toHaveCount(0);

  // Signed out, an invite link goes to sign-in first, and back afterwards.
  const signedOut = await browserFor(null);
  await signedOut.goto(turnedOff);
  await expect(signedOut).toHaveURL(
    `/sign-in?callbackURL=${encodeURIComponent(turnedOff)}`,
  );
});

test("an admin renames and deletes a workspace", async ({ page }) => {
  await createWorkspace(page, "Old name");
  const name = page.getByRole("textbox", { name: "Name", exact: true });
  await name.fill("New name");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(toast(page, "Renamed to “New name”")).toBeVisible();
  await expect(
    workspaceLinks(page).getByRole("link", { name: "New name" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Delete workspace" }).click();
  await page
    .getByRole("alertdialog", { name: "Delete “New name”?" })
    .getByRole("button", { name: "Delete workspace" })
    .click();
  await expect(page).toHaveURL("/");
  await expect(toast(page, "Deleted “New name”.")).toBeVisible();
  await expect(workspaceLinks(page)).toBeHidden();
});
