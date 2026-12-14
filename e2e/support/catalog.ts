// The catalog behind Discover (PRO-58), as the tests know it. The daily sync
// reads it from GitHub; the tests can't, so global-setup.ts writes this one
// in their database instead, replacing whatever was there. It's the same for
// every test, and no test changes it, except that adding grill-me to a
// library counts toward Trending (PRO-59). tdd has videos (PRO-60), which
// the tests never load from YouTube or Bilibili: fixtures.ts stands in for
// both.
import type { Client } from "pg";

import { E2E_EMAIL_DOMAIN } from "./settings";

/** The catalog's items the tests open by ID. */
export const CATALOG = {
  /** Matt Pocock's grill-me, MIT: its text is shown and can be copied. */
  grillMe: "e2e-grill-me",
  /** Matt Pocock's pr: credits another author, so it's only a link. */
  pr: "e2e-pr",
  /** Matt Pocock's tdd: has a video on YouTube and one on Bilibili. */
  tdd: "e2e-tdd",
  /**
   * Anthropic's docx, Apache-2.0. The most stars, and three people added it
   * this week, so it trends first, even if the tests add grill-me a few
   * times.
   */
  docx: "e2e-docx",
  /** Gone from its source. */
  hidden: "e2e-hidden",
  /** From a source that left the catalog. */
  hiddenSource: "e2e-hidden-source",
} as const;

export const GRILL_ME_SKILL = [
  "---",
  "name: grill-me",
  "description: Interview the user relentlessly about a plan or design.",
  "---",
  "",
  "Interview me relentlessly about every part of this plan.",
  "",
  "Ask one question at a time, and wait for my answer.",
  "",
].join("\n");

/** tdd's videos, as the sync saves them: made-up IDs, never loaded. */
export const TDD_VIDEOS = {
  youtube: {
    site: "youtube",
    id: "e2eTddVideo",
    title: "Red, green, refactor with an agent",
    start: 90,
    thumbnail: null,
  },
  bilibili: {
    site: "bilibili",
    id: "BV1e2eTddVdo",
    title: "TDD 实战",
    start: null,
    thumbnail: "https://i0.hdslb.com/bfs/archive/e2e-tdd.jpg",
  },
} as const;

const MATT = "https://github.com/mattpocock/skills";
const ANTHROPIC = "https://github.com/anthropics/skills";

/** How many people added docx to their library this week. */
export const DOCX_ADDS = 3;

/**
 * Writes the catalog, and the adds that make docx trend. Run after the
 * tests' users are removed: the people who added docx are test users too,
 * so the next run removes them.
 */
export async function seedCatalog(db: Client) {
  await db.query(`DELETE FROM "CatalogSource"`);
  // In UTC, as Prisma stores times: the columns have no time zone, so a Date
  // would be written in this computer's.
  const now = new Date().toISOString();
  for (const [key, repo, stars, hiddenAt] of [
    ["mattpocock-skills", "mattpocock/skills", 12_000, null],
    ["anthropic-skills", "anthropics/skills", 30_000, null],
    ["e2e-gone-skills", "gone/skills", 99_000, now],
  ] as const) {
    await db.query(
      `INSERT INTO "CatalogSource" (key, repo, stars, "syncedAt", "hiddenAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $4)`,
      [key, repo, stars, now, hiddenAt],
    );
  }

  const items = [
    {
      id: CATALOG.grillMe,
      sourceKey: "mattpocock-skills",
      path: "skills/productivity/grill-me",
      name: "grill-me",
      description: "Interview the user relentlessly about a plan or design.",
      content: GRILL_ME_SKILL,
      license: "MIT",
      url: `${MATT}/tree/main/skills/productivity/grill-me`,
      licenseUrl: `${MATT}/blob/main/LICENSE`,
      tags: ["coding", "planning"],
    },
    {
      id: CATALOG.tdd,
      sourceKey: "mattpocock-skills",
      path: "skills/engineering/tdd",
      name: "tdd",
      description: "Test-driven development with a red-green-refactor loop.",
      content: "---\nname: tdd\n---\n\nWrite a failing test first.\n",
      license: "MIT",
      url: `${MATT}/tree/main/skills/engineering/tdd`,
      licenseUrl: `${MATT}/blob/main/LICENSE`,
      tags: ["coding", "testing"],
      videos: [TDD_VIDEOS.youtube, TDD_VIDEOS.bilibili],
    },
    {
      id: CATALOG.pr,
      sourceKey: "mattpocock-skills",
      path: "skills/engineering/pr",
      name: "pr",
      description: "Open a pull request with a clear description.",
      content: null,
      license: null,
      url: `${MATT}/tree/main/skills/engineering/pr`,
      licenseUrl: `${MATT}/blob/main/LICENSE`,
      tags: ["coding", "review"],
    },
    {
      id: CATALOG.docx,
      sourceKey: "anthropic-skills",
      path: "skills/docx",
      name: "docx",
      description: "Create, edit and review Word documents.",
      content: "---\nname: docx\n---\n\nUse python-docx to edit the file.\n",
      license: "Apache-2.0",
      url: `${ANTHROPIC}/tree/main/skills/docx`,
      licenseUrl: `${ANTHROPIC}/blob/main/skills/docx/LICENSE.txt`,
      tags: ["documents"],
    },
    {
      id: CATALOG.hidden,
      sourceKey: "anthropic-skills",
      path: "skills/retired",
      name: "retired-skill",
      description: "A plan nobody needs any more.",
      content: null,
      license: null,
      url: `${ANTHROPIC}/tree/main/skills/retired`,
      licenseUrl: null,
      tags: ["planning"],
      hiddenAt: now,
    },
    {
      id: CATALOG.hiddenSource,
      sourceKey: "e2e-gone-skills",
      path: "skills/gone",
      name: "gone-skill",
      description: "A plan from a source that left.",
      content: null,
      license: null,
      url: "https://github.com/gone/skills/tree/main/skills/gone",
      licenseUrl: null,
      tags: ["planning"],
    },
  ];
  // Each item a minute newer than the one before, for the Newest sort.
  const minutesAgo = (minutes: number) =>
    new Date(Date.now() - minutes * 60_000).toISOString();
  for (const [index, item] of items.entries()) {
    await db.query(
      `INSERT INTO "CatalogItem" (id, "sourceKey", path, name, description, content, license, url, "licenseUrl", tags, videos, "hiddenAt", "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        item.id,
        item.sourceKey,
        item.path,
        item.name,
        item.description,
        item.content,
        item.license,
        item.url,
        item.licenseUrl,
        item.tags,
        JSON.stringify("videos" in item ? item.videos : []),
        "hiddenAt" in item ? item.hiddenAt : null,
        minutesAgo(items.length - index),
        now,
      ],
    );
  }

  const yesterday = minutesAgo(24 * 60);
  for (let fan = 1; fan <= DOCX_ADDS; fan++) {
    const id = `e2e-docx-fan-${fan}`;
    await db.query(
      `INSERT INTO "User" (id, name, email, "createdAt", "updatedAt")
       VALUES ($1, $2, $3, $4, $4)`,
      [id, `Docx fan ${fan}`, `docx-fan-${fan}@${E2E_EMAIL_DOMAIN}`, now],
    );
    await db.query(
      `INSERT INTO "CatalogAdd" ("itemId", "userId", "createdAt")
       VALUES ($1, $2, $3)`,
      [CATALOG.docx, id, yesterday],
    );
  }
}
