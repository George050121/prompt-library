import { readFile } from "node:fs/promises";

import { createPrompt, toast } from "../support/library";
import { expect, test } from "../support/fixtures";

// Exporting a folder as Claude Code commands (PRO-54). The zip stores its
// files as they are, so their names and text can be read from its bytes.

test("export a folder as Claude Code commands", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New folder" }).click();
  const name = page.getByRole("textbox", { name: "Name for the new folder" });
  await name.fill("Code review");
  await name.press("Enter");
  await expect(toast(page, "Created folder “Code review”")).toBeVisible();

  await createPrompt(page, {
    title: "Release notes",
    body: "Turn this changelog into release notes: {{changelog}}. Use a {{tone:friendly}} tone.",
    folder: "Code review",
  });
  await page
    .getByRole("navigation", { name: "Folders" })
    .getByRole("link", { name: /^Code review/ })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Code review" }),
  ).toBeVisible();

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export" }).click();
  await page
    .getByRole("menuitem", { name: "Claude Code commands (.zip)" })
    .click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    /^prompt-library-claude-code-code-review-\d{4}-\d{2}-\d{2}\.zip$/,
  );
  await expect(
    toast(page, "Unzip it at the top of a repository."),
  ).toBeVisible();

  const zip = (await readFile(await file.path())).toString("utf8");
  expect(zip).toContain(".claude/skills/release-notes/SKILL.md");
  expect(zip).toContain(
    [
      "---",
      'name: "release-notes"',
      'description: "Release notes"',
      'argument-hint: "[changelog] [tone: friendly]"',
      'arguments: ["changelog","tone"]',
      "disable-model-invocation: true",
      "---",
      "",
      "Turn this changelog into release notes: $changelog. Use a $tone tone.",
      "",
      'If no tone is given, use "friendly".',
    ].join("\n"),
  );
});
