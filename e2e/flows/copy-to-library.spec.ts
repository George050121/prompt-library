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
} from "../support/workspaces";

// Copying a shared prompt to your own library (PRO-53). Test User makes the
// workspace and a prompt in it; Grace Teammate joins, copies it, and edits
// her copy.

test("a teammate copies a shared prompt to her library and edits the copy", async ({
  page,
  browserFor,
}) => {
  const workspaceId = await createWorkspace(page, "Design team");
  const invitePath = await createInviteLink(page);
  const theirs = await browserFor("Grace Teammate");
  await joinWorkspace(theirs, invitePath, workspaceId);

  const sharedId = await createPrompt(page, {
    title: "Release notes",
    body: "Summarize the changes in {{version}}.",
    category: "Writing",
    tags: ["release"],
    workspaceId,
  });

  // She copies it from the shared prompt's menu, and the copy opens.
  await theirs.goto(`/prompts/${sharedId}`);
  await theirs.getByRole("button", { name: "More actions" }).click();
  await theirs.getByRole("menuitem", { name: "Copy to my library" }).click();
  await expect(
    toast(theirs, "Copied “Release notes” to your library"),
  ).toBeVisible();
  await expect(theirs).toHaveURL(/\/prompts\/[^/]+$/);
  await expect(theirs).not.toHaveURL(`/prompts/${sharedId}`);
  const copyId = new URL(theirs.url()).pathname.split("/").at(-1)!;

  // Her sidebar lists the category and the tag the copy added for her.
  await expect(
    theirs
      .getByRole("navigation", { name: "Categories" })
      .getByRole("link", { name: "Writing 1 prompt" }),
  ).toBeVisible();
  await expect(
    theirs
      .getByRole("navigation", { name: "Tags" })
      .getByRole("link", { name: /release/ }),
  ).toBeVisible();

  // It's in her own library, unfiled, with the same text, category and tags.
  await expect(
    theirs.getByRole("heading", { level: 1, name: "Release notes" }),
  ).toBeVisible();
  await expect(
    theirs.getByRole("navigation", { name: "Breadcrumb" }),
  ).toHaveText("All prompts");
  await expect(promptDetails(theirs)).not.toContainText("Workspace");
  await expect(promptDetails(theirs)).toContainText("FolderNone");
  await expect(promptText(theirs)).toHaveText(
    "Summarize the changes in {{version}}.",
  );
  await expect(
    theirs.getByRole("article").getByText("Writing", { exact: true }),
  ).toBeVisible();
  await expect(theirs.getByRole("list", { name: "Tags" })).toHaveText(
    "#release",
  );

  // Its history starts with one version that says where it came from.
  await promptDetails(theirs)
    .getByRole("link", { name: "View history" })
    .click();
  await expect(
    theirs.getByRole("navigation", { name: "1 version" }).getByRole("link"),
  ).toHaveText([/^Version 1Current.*Created · .*Copied from Design team$/]);

  // She edits her copy. A link, rather than loading the page, so the form is
  // ready before she types.
  await theirs.getByRole("link", { name: "Edit the prompt" }).click();
  await theirs
    .getByRole("textbox", { name: "Prompt" })
    .fill("Summarize the changes in {{version}} for customers.");
  await theirs.getByRole("button", { name: /Save changes/ }).click();
  await expect(theirs).toHaveURL(`/prompts/${copyId}`);
  await expect(promptText(theirs)).toHaveText(
    "Summarize the changes in {{version}} for customers.",
  );

  // The shared prompt is unchanged, for everyone.
  await page.goto(`/prompts/${sharedId}`);
  await expect(promptText(page)).toHaveText(
    "Summarize the changes in {{version}}.",
  );
  await expect(promptDetails(page)).toContainText("History1 version");

  // Her library lists the copy; the workspace still has only the original.
  await theirs.goto("/");
  await expect(
    theirs.getByRole("heading", { name: "Release notes" }),
  ).toHaveCount(1);
  await theirs.goto(`/workspaces/${workspaceId}`);
  await expect(
    theirs.getByRole("heading", { name: "Release notes" }),
  ).toHaveCount(1);

  // Prompts in her own library have no Copy to my library: Duplicate does it.
  await theirs.goto(`/prompts/${copyId}`);
  await theirs.getByRole("button", { name: "More actions" }).click();
  await expect(
    theirs.getByRole("menuitem", { name: "Duplicate" }),
  ).toBeVisible();
  await expect(
    theirs.getByRole("menuitem", { name: "Copy to my library" }),
  ).toHaveCount(0);
});
