import { createPrompt, toast } from "../support/library";
import { expect, test } from "../support/fixtures";

test.use({ permissions: ["clipboard-read", "clipboard-write"] });

test("the Get started guide ticks off steps, hides, and comes back from the user menu", async ({
  page,
}) => {
  await page.goto("/");
  const guide = page.getByRole("region", { name: "Get started" });
  await expect(guide).toContainText("0 of 5 done");
  await expect(
    page.getByRole("heading", { name: "Your library is empty" }),
  ).toBeVisible();

  // A search keeps it out of the way.
  await page.goto("/?q=email");
  await expect(
    page.getByRole("heading", { name: "No prompts match “email”" }),
  ).toBeVisible();
  await expect(guide).toBeHidden();

  // Adding a prompt is the first step.
  await createPrompt(page, {
    title: "Follow-up email",
    body: "Write a follow-up email to {{name}}.",
  });
  await page.goto("/");
  await expect(guide).toContainText("1 of 5 done");
  await expect(
    guide.getByRole("heading", { name: "Add some prompts (done)" }),
  ).toBeVisible();

  // Copying it is the second: the guide links to it.
  await guide
    .getByRole("link", { name: "Open “Follow-up email”" })
    .first()
    .click();
  await page.getByRole("button", { name: "Copy…" }).click();
  const dialog = page.getByRole("dialog", { name: "Fill in and copy" });
  await dialog.getByLabel("name").fill("Ada");
  await dialog.getByRole("button", { name: /Copy filled-in prompt/ }).click();
  await expect(toast(page, "Copied “Follow-up email”")).toBeVisible();
  await page.goto("/");
  await expect(guide).toContainText("2 of 5 done");
  await expect(
    guide.getByRole("heading", { name: "Fill in and copy a prompt (done)" }),
  ).toBeVisible();

  // The guide makes a workspace, then opens its Members page to invite people.
  await guide.getByRole("button", { name: "Create a workspace" }).click();
  const newWorkspace = page.getByRole("dialog", { name: "New workspace" });
  await newWorkspace.getByRole("textbox", { name: "Name" }).fill("Design team");
  await newWorkspace.getByRole("button", { name: "Create workspace" }).click();
  await expect(toast(page, "Created “Design team”")).toBeVisible();
  await expect(page).toHaveURL(/\/workspaces\/[^/]+\/members$/);
  await expect(
    page
      .getByRole("navigation", { name: "Workspaces" })
      .getByRole("link", { name: /^Design team/ }),
  ).toBeVisible();
  await page.goto("/");
  await expect(guide).toContainText("3 of 5 done");
  await expect(
    guide.getByRole("heading", { name: "Share with your team (done)" }),
  ).toBeVisible();

  // Hidden, it stays hidden.
  await guide.getByRole("button", { name: "Hide guide" }).click();
  await expect(
    toast(
      page,
      "Hid the guide. To see it again, choose Get started guide in your user menu.",
    ),
  ).toBeVisible();
  await expect(guide).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole("link", { name: "Follow-up email", exact: true }),
  ).toBeVisible();
  await expect(guide).toBeHidden();

  // The user menu brings it back, on All prompts.
  await page.goto("/trash");
  await page.getByRole("button", { name: "Open user menu" }).click();
  await page.getByRole("menuitem", { name: "Get started guide" }).click();
  await expect(page).toHaveURL("/");
  await expect(guide).toContainText("3 of 5 done");
});
