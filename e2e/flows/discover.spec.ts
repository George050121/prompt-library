import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { expectNoViolations } from "../support/axe";
import {
  CATALOG,
  DOCX_ADDS,
  GRILL_ME_SKILL,
  TDD_VIDEOS,
} from "../support/catalog";
import { expect, test, type VideoRequest } from "../support/fixtures";
import { E2E_BASE_URL } from "../support/settings";
import { promptDetails, promptText, toast } from "../support/library";

// Discover (PRO-58): browsing the catalog of public skills, and taking one,
// trending first (PRO-59), and watching how to use one (PRO-60). The catalog
// is the one e2e/support/catalog.ts writes before the tests, with docx added
// by a few people this week and videos for tdd.

const cards = (page: Page) =>
  page.getByRole("list", { name: "Skills" }).getByRole("heading");

const trending = (page: Page) =>
  page.getByRole("list", { name: "Trending this week" }).getByRole("listitem");

/** An item's entry in Trending this week. */
const trendingEntry = (page: Page, name: string) =>
  trending(page).filter({
    has: page.getByRole("link", { name, exact: true }),
  });

test("browse, filter, search and open Discover", async ({ page }) => {
  // Discover is in the sidebar.
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Main" })
    .getByRole("link", { name: "Discover" })
    .click();
  await expect(page).toHaveURL("/discover");
  await expect(
    page.getByRole("heading", { level: 1, name: "Discover" }),
  ).toBeVisible();

  // Trending this week: docx, which people added, first, with its adds and
  // stars. Other tests may add grill-me too.
  await expect(trending(page).first()).toHaveText(
    new RegExp(`docx.*anthropics/skills.*${DOCX_ADDS} adds this week.*30K`),
  );
  await expect(
    trending(page).first().getByRole("link", { name: "docx" }),
  ).toHaveAttribute("href", `/discover/${CATALOG.docx}`);
  await expect(trendingEntry(page, "tdd")).toHaveCount(0);

  // Then everything, trending first: adds this week, and stars. Hidden items,
  // and items of hidden sources, aren't there.
  await expect(cards(page)).toHaveText(["docx", "grill-me", "pr", "tdd"]);
  await expect(page.getByText("4 skills, trending first")).toBeVisible();
  await expect(
    page
      .getByRole("list", { name: "Skills" })
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name: "docx" }) }),
  ).toContainText(`${DOCX_ADDS} adds this week`);
  const grillMe = page
    .getByRole("list", { name: "Skills" })
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "grill-me" }) });
  await expect(grillMe).toContainText(
    "Interview the user relentlessly about a plan or design.",
  );
  await expect(grillMe).toContainText("Matt Pocock");
  await expect(grillMe).toContainText("mattpocock/skills");
  await expect(grillMe).toContainText("12K");
  await expect(grillMe).toContainText("MIT");
  await expect(
    grillMe.getByRole("list", { name: "Workflow tags" }).getByRole("link"),
  ).toHaveText(["coding", "planning"]);

  // Sorted by most stars, or newest to the catalog, instead.
  const sort = page.getByRole("combobox", { name: "Sort" });
  await sort.selectOption("Most stars");
  await expect(page).toHaveURL("/discover?sort=stars");
  await expect(page.getByText("4 skills, most stars first")).toBeVisible();
  await expect(cards(page)).toHaveText(["docx", "grill-me", "pr", "tdd"]);
  await sort.selectOption("Newest");
  await expect(page).toHaveURL("/discover?sort=newest");
  await expect(page.getByText("4 skills, newest first")).toBeVisible();
  await expect(cards(page)).toHaveText(["docx", "pr", "tdd", "grill-me"]);
  await sort.selectOption("Trending");
  await expect(page).toHaveURL("/discover");

  // By workflow, then by source too. Trending this week is for the whole
  // catalog, so it goes.
  const workflow = page.getByRole("combobox", { name: "Workflow" });
  const source = page.getByRole("combobox", { name: "Source" });
  await workflow.selectOption("coding");
  await expect(page).toHaveURL("/discover?tag=coding");
  await expect(cards(page)).toHaveText(["grill-me", "pr", "tdd"]);
  await expect(
    page.getByRole("heading", { name: "Trending this week" }),
  ).toHaveCount(0);
  await source.selectOption({ label: "anthropics/skills" });
  await expect(page).toHaveURL("/discover?tag=coding&source=anthropic-skills");
  await expect(
    page.getByRole("heading", { name: "Nothing matches" }),
  ).toBeVisible();
  await workflow.selectOption("All workflows");
  await expect(cards(page)).toHaveText(["docx"]);

  // A card's tag filters by it; Clear shows everything again.
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(page).toHaveURL("/discover");
  await expect(cards(page)).toHaveCount(4);
  await grillMe.getByRole("link", { name: "planning" }).click();
  await expect(page).toHaveURL("/discover?tag=planning");
  await expect(cards(page)).toHaveText(["grill-me"]);

  // Search looks in titles and descriptions.
  await page.getByRole("button", { name: "Clear" }).click();
  const search = page.getByRole("searchbox", { name: "Search Discover" });
  await search.fill("red-green");
  await expect(page).toHaveURL("/discover?q=red-green");
  await expect(cards(page)).toHaveText(["tdd"]);
  await search.fill("word documents");
  await search.press("Enter");
  await expect(cards(page)).toHaveText(["docx"]);
  // Back undoes it.
  await page.goBack();
  await expect(cards(page)).toHaveText(["tdd"]);
  await expect(search).toHaveValue("red-green");

  // An entry whose license allows it shows its full text, with its author,
  // source and license.
  await page.goto("/discover");
  // In the list: another test may have made it trend too.
  await page
    .getByRole("list", { name: "Skills" })
    .getByRole("link", { name: "grill-me" })
    .click();
  await expect(page).toHaveURL(`/discover/${CATALOG.grillMe}`);
  await expect(
    page.getByRole("heading", { level: 1, name: "grill-me" }),
  ).toBeVisible();
  await expect(page.getByRole("region", { name: "Skill text" })).toHaveText(
    GRILL_ME_SKILL.trimEnd(),
  );
  const details = page.getByRole("region", { name: "Details" });
  await expect(
    details.getByRole("link", { name: "Matt Pocock" }),
  ).toHaveAttribute("href", "https://github.com/mattpocock");
  await expect(
    details.getByRole("link", { name: "mattpocock/skills" }),
  ).toHaveAttribute("href", "https://github.com/mattpocock/skills");
  await expect(details).toContainText("12,000 stars on GitHub");
  await expect(details.getByRole("link", { name: "MIT" })).toHaveAttribute(
    "href",
    "https://github.com/mattpocock/skills/blob/main/LICENSE",
  );
  await expect(
    page.getByRole("button", { name: "Add to my library" }),
  ).toBeVisible();

  // One whose license doesn't says so and links to its source instead.
  await page
    .getByRole("navigation", { name: "Breadcrumb" })
    .getByRole("link", { name: "Discover" })
    .click();
  await page.getByRole("link", { name: "pr", exact: true }).click();
  await expect(page).toHaveURL(`/discover/${CATALOG.pr}`);
  await expect(
    page.getByRole("heading", { name: "Read it on GitHub" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View on GitHub" }),
  ).toHaveAttribute(
    "href",
    "https://github.com/mattpocock/skills/tree/main/skills/engineering/pr",
  );
  await expect(page.getByRole("region", { name: "Skill text" })).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add to my library" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Export as Claude Code skill" }),
  ).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Details" })).toContainText(
    "LicenseNot confirmed",
  );

  // Hidden entries aren't there, even by their link.
  for (const id of [CATALOG.hidden, CATALOG.hiddenSource]) {
    await page.goto(`/discover/${id}`);
    await expect(
      page.getByRole("heading", { level: 1, name: "This isn’t on Discover" }),
    ).toBeVisible();
  }
});

test("watch how to use a skill, loading its player only on a click", async ({
  page,
  videoRequests,
}) => {
  const { youtube, bilibili } = TDD_VIDEOS;
  const isPlayer = (request: VideoRequest) =>
    /^https:\/\/(www\.youtube-nocookie\.com|player\.bilibili\.com)\//.test(
      request.url,
    );

  // Cards with videos say so.
  await page.goto("/discover");
  const skills = page.getByRole("list", { name: "Skills" });
  const card = (name: string) =>
    skills
      .getByRole("listitem")
      .filter({ has: page.getByRole("heading", { name }) });
  await expect(card("tdd")).toContainText("2 videos");
  await expect(card("grill-me")).not.toContainText(/video/i);

  // The entry's page shows the first video's thumbnail, and nothing has
  // loaded from either site but thumbnails, which don't say which page
  // showed them.
  await skills.getByRole("link", { name: "tdd" }).click();
  await expect(page).toHaveURL(`/discover/${CATALOG.tdd}`);
  const videos = page.getByRole("region", { name: "Videos" });
  const play = videos.getByRole("button", {
    name: `Play “${youtube.title}” from YouTube`,
  });
  await expect(play).toBeVisible();
  await expect(videos.locator("iframe")).toHaveCount(0);
  await expect
    .poll(() => videoRequests.map((request) => request.url))
    .toContain(`https://i.ytimg.com/vi/${youtube.id}/hqdefault.jpg`);
  expect(videoRequests.filter(isPlayer)).toEqual([]);
  for (const request of videoRequests) expect(request.referer).toBeNull();

  // Play loads YouTube's player from youtube-nocookie.com, from its start,
  // telling it only which site it's on.
  await play.click();
  const player = videos.locator("iframe");
  await expect(player).toHaveAttribute(
    "src",
    `https://www.youtube-nocookie.com/embed/${youtube.id}?autoplay=1&rel=0&start=90`,
  );
  await expect(player).toHaveAttribute("title", youtube.title);
  await expect(
    page.frameLocator("iframe").getByText("Stand-in player"),
  ).toBeVisible();
  expect(videoRequests.filter(isPlayer)).toEqual([
    {
      url: `https://www.youtube-nocookie.com/embed/${youtube.id}?autoplay=1&rel=0&start=90`,
      referer: `${new URL(E2E_BASE_URL).origin}/`,
    },
  ]);
  await expect(
    videos.getByRole("link", { name: "Watch on YouTube" }),
  ).toHaveAttribute(
    "href",
    `https://www.youtube.com/watch?v=${youtube.id}&t=90s`,
  );

  // Picking the other video plays it, from Bilibili's player.
  const list = videos.getByRole("list", { name: "Pick a video" });
  const other = list.getByRole("button", { name: new RegExp(bilibili.title) });
  await other.click();
  await expect(player).toHaveAttribute(
    "src",
    `https://player.bilibili.com/player.html?bvid=${bilibili.id}&autoplay=1`,
  );
  await expect(
    page.frameLocator("iframe").getByText("Stand-in player"),
  ).toBeVisible();
  await expect(other).toHaveAttribute("aria-current", "true");
  await expect(
    videos.getByRole("link", { name: "Watch on Bilibili" }),
  ).toHaveAttribute("href", `https://www.bilibili.com/video/${bilibili.id}`);

  // Accessible with a player in the page too. The fixtures fail the test if
  // any of this broke the Content Security Policy.
  await expectNoViolations(page);
});

test("add a skill to my library, keeping its author and source", async ({
  page,
}) => {
  await page.goto(`/discover/${CATALOG.grillMe}`);
  await page.getByRole("button", { name: "Add to my library" }).click();
  await expect(toast(page, "Added “grill-me” to your library")).toBeVisible();
  await expect(page).toHaveURL(/\/prompts\/[^/]+$/);

  // The copy is the user's own prompt: the skill's instructions, and a
  // description that says where it came from.
  await expect(
    page.getByRole("heading", { level: 1, name: "grill-me" }),
  ).toBeVisible();
  await expect(promptText(page)).toHaveText(
    "Interview me relentlessly about every part of this plan.\n\nAsk one question at a time, and wait for my answer.",
  );
  const description = page
    .getByRole("article")
    .getByText(/^Interview the user relentlessly/);
  await expect(description).toHaveText(
    [
      "Interview the user relentlessly about a plan or design.",
      "",
      "From mattpocock/skills by Matt Pocock: https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me",
      "License: MIT, https://github.com/mattpocock/skills/blob/main/LICENSE",
    ].join("\n"),
  );
  await expect(promptDetails(page)).not.toContainText("Workspace");
  await expect(promptDetails(page)).toContainText("FolderNone");

  // Its history says where it came from too.
  await promptDetails(page).getByRole("link", { name: "View history" }).click();
  await expect(
    page.getByRole("navigation", { name: "1 version" }).getByRole("link"),
  ).toHaveText([
    /^Version 1Current.*Created · .*Copied from mattpocock\/skills on Discover$/,
  ]);
});

test("adding a skill counts toward Trending, once per person", async ({
  page,
}) => {
  await page.goto(`/discover/${CATALOG.grillMe}`);
  await page.getByRole("button", { name: "Add to my library" }).click();
  await expect(toast(page, "Added “grill-me” to your library")).toBeVisible();

  // Other tests add grill-me too, so count from here.
  await page.goto("/discover");
  const grillMe = trendingEntry(page, "grill-me");
  await expect(grillMe).toContainText(/\d+ adds? this week/);
  const adds = (await grillMe.textContent())?.match(/(\d+) adds? this week/);
  const before = Number(adds?.[1]);
  expect(before).toBeGreaterThan(0);

  // Adding it again makes another copy, but they're still one person.
  await page.goto(`/discover/${CATALOG.grillMe}`);
  await page.getByRole("button", { name: "Add to my library" }).click();
  await expect(toast(page, "Added “grill-me” to your library")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "grill-me (2)" }),
  ).toBeVisible();
  await page.goto("/discover");
  await expect(grillMe).toContainText(
    before === 1 ? "1 add this week" : `${before} adds this week`,
  );
});

test("export a skill for Claude Code", async ({ page }) => {
  await page.goto(`/discover/${CATALOG.grillMe}`);

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export as Claude Code skill" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(
    /^prompt-library-claude-code-grill-me-\d{4}-\d{2}-\d{2}\.zip$/,
  );
  await expect(toast(page, "type /grill-me to run it")).toBeVisible();

  // The zip stores its files as they are, so they can be read from its bytes:
  // the SKILL.md exactly as published, and who made it and where it's from.
  const zip = (await readFile(await file.path())).toString("utf8");
  expect(zip).toContain(".claude/skills/grill-me/SKILL.md");
  expect(zip).toContain(GRILL_ME_SKILL);
  expect(zip).toContain(".claude/skills/grill-me/SOURCE.md");
  expect(zip).toContain(
    "- Author: Matt Pocock, https://github.com/mattpocock\n- Source: https://github.com/mattpocock/skills/tree/main/skills/productivity/grill-me\n- License: MIT, https://github.com/mattpocock/skills/blob/main/LICENSE",
  );

  // An entry whose license doesn't allow it can't be exported, even by its link.
  const response = await page.request.get(`/api/discover/${CATALOG.pr}/skill`);
  expect(response.status()).toBe(403);
  expect(await response.text()).toContain("Get it from its source.");
});
