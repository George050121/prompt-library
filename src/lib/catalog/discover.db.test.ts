import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { getPrompt } from "@/lib/prompts/service";

import {
  CatalogCopyError,
  copyCatalogItemToOwnLibrary,
  getCatalogItem,
  getDiscoverPage,
  getTrendingScores,
} from "./discover";

// Discover (PRO-58) and Trending (PRO-59), against the test database. The
// catalog tables hold no user data, so each test starts them empty, as the
// sync's tests do; emptying them removes their adds too. Matt Pocock's
// skills are in the catalog file, so their author comes from it;
// "someone/skills" isn't, so its author is the repo's owner.

/** When the tests read Trending: adds after a week before it count. */
const NOW = new Date("2026-12-13T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);

const userIds: string[] = [];

const GRILL_ME = [
  "---",
  "name: grill-me",
  "description: Interview me about a plan.",
  "license: MIT",
  "---",
  "",
  "Ask me one question at a time about the plan.",
  "",
].join("\n");

async function newUser() {
  const user = await prisma.user.create({
    data: { name: "Ada", email: `discover-${randomUUID()}@example.test` },
  });
  userIds.push(user.id);
  return user.id;
}

function item(
  sourceKey: string,
  name: string,
  data: Partial<{
    description: string;
    content: string | null;
    license: string | null;
    tags: string[];
    hiddenAt: Date;
    createdAt: Date;
    videos: Prisma.InputJsonValue;
  }> = {},
) {
  return {
    id: `${sourceKey}-${name}`,
    sourceKey,
    path: `skills/${name}`,
    name,
    description: "",
    content: null,
    license: null,
    url: `https://github.com/x/tree/main/skills/${name}`,
    licenseUrl: "https://github.com/x/blob/main/LICENSE",
    tags: [],
    ...data,
  };
}

beforeEach(async () => {
  await prisma.catalogItem.deleteMany();
  await prisma.catalogSource.deleteMany();
  const syncedAt = new Date("2026-12-12T06:00:00Z");
  await prisma.catalogSource.createMany({
    data: [
      {
        key: "mattpocock-skills",
        repo: "mattpocock/skills",
        stars: 900,
        syncedAt,
      },
      { key: "someone-skills", repo: "someone/skills", stars: 5000, syncedAt },
      // Its first sync hasn't worked yet, or it left the catalog file.
      {
        key: "hidden-skills",
        repo: "hidden/skills",
        stars: 99_999,
        hiddenAt: syncedAt,
      },
    ],
  });
  await prisma.catalogItem.createMany({
    data: [
      item("mattpocock-skills", "grill-me", {
        description: "Interview me about a plan.",
        content: GRILL_ME,
        license: "MIT",
        tags: ["coding", "planning"],
        createdAt: new Date("2026-12-01T06:00:00Z"),
        // With a row that isn't a video it can play, which it leaves out.
        videos: [
          GRILL_ME_VIDEOS[0]!,
          { site: "vimeo", id: "1", title: "Elsewhere", start: null },
          GRILL_ME_VIDEOS[1]!,
        ],
      }),
      item("mattpocock-skills", "tdd", {
        description: "Red, green, refactor.",
        tags: ["coding", "testing"],
        createdAt: new Date("2026-12-05T06:00:00Z"),
      }),
      item("someone-skills", "pdf", {
        description: "Fill in PDF forms.",
        tags: ["documents"],
        createdAt: new Date("2026-12-03T06:00:00Z"),
      }),
      // Gone from its source.
      item("someone-skills", "retired", {
        description: "A plan nobody needs.",
        tags: ["planning", "retired"],
        hiddenAt: syncedAt,
      }),
      item("hidden-skills", "secret", {
        description: "Planning in secret.",
        tags: ["planning", "secret"],
      }),
    ],
  });
});

afterAll(async () => {
  await prisma.catalogItem.deleteMany();
  await prisma.catalogSource.deleteMany();
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
});

const GRILL_ME_VIDEOS = [
  {
    site: "youtube",
    id: "dQw4w9WgXcQ",
    title: "Grilling a plan",
    start: 90,
    thumbnail: null,
  },
  {
    site: "bilibili",
    id: "BV1GJ411x7h7",
    title: "grill-me 教程",
    start: null,
    thumbnail: "https://i0.hdslb.com/bfs/archive/cover.jpg",
  },
];

const names = (page: Awaited<ReturnType<typeof getDiscoverPage>>) =>
  page.items.map((entry) => entry.name);

/** Adds for an item, each by a new user, at these times. */
async function addsFor(itemId: string, ...times: Date[]) {
  for (const createdAt of times) {
    await prisma.catalogAdd.create({
      data: { itemId, userId: await newUser(), createdAt },
    });
  }
}

describe("getDiscoverPage", () => {
  it("lists what isn't hidden, most stars first while nothing's added", async () => {
    const page = await getDiscoverPage({}, NOW);

    expect(names(page)).toEqual(["pdf", "grill-me", "tdd"]);
    expect(page.trending).toEqual([]);
    expect(page.tags).toEqual(["coding", "documents", "planning", "testing"]);
    expect(page.sources).toEqual([
      { key: "someone-skills", repo: "someone/skills", stars: 5000 },
      { key: "mattpocock-skills", repo: "mattpocock/skills", stars: 900 },
    ]);
  });

  it("gives each item its author, source, stars, license and tags", async () => {
    const [, grillMe] = (await getDiscoverPage({}, NOW)).items;

    expect(grillMe).toEqual({
      id: "mattpocock-skills-grill-me",
      name: "grill-me",
      description: "Interview me about a plan.",
      license: "MIT",
      tags: ["coding", "planning"],
      source: {
        key: "mattpocock-skills",
        repo: "mattpocock/skills",
        stars: 900,
      },
      author: {
        name: "Matt Pocock",
        url: "https://github.com/mattpocock",
        avatarUrl: "https://avatars.githubusercontent.com/mattpocock?s=96",
      },
      addsThisWeek: 0,
      videoCount: 2,
    });
  });

  it("filters by workflow tag and by source", async () => {
    expect(names(await getDiscoverPage({ tag: "planning" }))).toEqual([
      "grill-me",
    ]);
    expect(names(await getDiscoverPage({ tag: "secret" }))).toEqual([]);
    expect(
      names(await getDiscoverPage({ source: "mattpocock-skills" })),
    ).toEqual(["grill-me", "tdd"]);
    expect(names(await getDiscoverPage({ source: "hidden-skills" }))).toEqual(
      [],
    );
    expect(
      names(await getDiscoverPage({ tag: "coding", source: "someone-skills" })),
    ).toEqual([]);
  });

  it("searches titles and descriptions for every word, in any case", async () => {
    expect(names(await getDiscoverPage({ search: "PLAN" }))).toEqual([
      "grill-me",
    ]);
    expect(names(await getDiscoverPage({ search: "grill-me" }))).toEqual([
      "grill-me",
    ]);
    expect(names(await getDiscoverPage({ search: "refactor green" }))).toEqual([
      "tdd",
    ]);
    expect(names(await getDiscoverPage({ search: "pdf plan" }))).toEqual([]);
    // Not the hidden ones.
    expect(names(await getDiscoverPage({ search: "secret" }))).toEqual([]);
  });
});

describe("Trending", () => {
  it("scores the source's stars on a log scale while nothing's added", async () => {
    const scores = await getTrendingScores(NOW);

    expect(scores.map(({ id, adds }) => [id, adds])).toEqual([
      ["someone-skills-pdf", 0],
      ["mattpocock-skills-grill-me", 0],
      ["mattpocock-skills-tdd", 0],
    ]);
    expect(scores[0]!.score).toBeCloseTo(Math.log10(5001));
    expect(scores[1]!.score).toBeCloseTo(Math.log10(901));
  });

  it("adds each add of the last 7 days to the score", async () => {
    await addsFor("mattpocock-skills-tdd", daysAgo(1), daysAgo(6.9));
    await addsFor("mattpocock-skills-grill-me", daysAgo(2));
    // Too long ago, and not yet.
    await addsFor("someone-skills-pdf", daysAgo(8), daysAgo(7));
    await addsFor("someone-skills-pdf", new Date(NOW.getTime() + 60_000));

    const scores = await getTrendingScores(NOW);

    expect(scores.map(({ id, adds }) => [id, adds])).toEqual([
      ["mattpocock-skills-tdd", 2],
      ["mattpocock-skills-grill-me", 1],
      ["someone-skills-pdf", 0],
    ]);
    expect(scores[0]!.score).toBeCloseTo(2 + Math.log10(901));
  });

  it("lets a smaller repo's item pass a bigger one's with enough adds", async () => {
    // log10(5001) - log10(901) is about 0.74, so one add is enough.
    await addsFor("mattpocock-skills-grill-me", daysAgo(1));

    expect(names(await getDiscoverPage({}, NOW))).toEqual([
      "grill-me",
      "pdf",
      "tdd",
    ]);
  });

  it("shows the top 5 added this week, with their adds", async () => {
    await prisma.catalogItem.createMany({
      data: ["a", "b", "c", "d"].map((name) =>
        item("someone-skills", name, { tags: ["more"] }),
      ),
    });
    await addsFor("someone-skills-a", daysAgo(1));
    await addsFor("someone-skills-b", daysAgo(1), daysAgo(2), daysAgo(3));
    await addsFor("someone-skills-c", daysAgo(1));
    await addsFor("someone-skills-d", daysAgo(1));
    await addsFor("mattpocock-skills-tdd", daysAgo(1), daysAgo(2));
    await addsFor("mattpocock-skills-grill-me", daysAgo(1));
    // Hidden items don't trend.
    await addsFor("someone-skills-retired", daysAgo(1), daysAgo(1));
    await addsFor("hidden-skills-secret", daysAgo(1), daysAgo(1));

    const page = await getDiscoverPage({}, NOW);

    // tdd's 2 adds and 900 stars beat 1 add and 5,000 stars; grill-me is
    // 6th.
    expect(
      page.trending.map(({ name, addsThisWeek }) => [name, addsThisWeek]),
    ).toEqual([
      ["b", 3],
      ["tdd", 2],
      ["a", 1],
      ["c", 1],
      ["d", 1],
    ]);
    expect(names(page)).toEqual(["b", "tdd", "a", "c", "d", "grill-me", "pdf"]);
    expect(page.items.find((entry) => entry.name === "pdf")?.addsThisWeek).toBe(
      0,
    );
  });

  it("isn't shown on a searched or filtered page", async () => {
    await addsFor("mattpocock-skills-grill-me", daysAgo(1));

    expect((await getDiscoverPage({ tag: "coding" }, NOW)).trending).toEqual(
      [],
    );
    expect((await getDiscoverPage({ search: "plan" }, NOW)).trending).toEqual(
      [],
    );
    // Sorting isn't filtering.
    const sorted = await getDiscoverPage({ sort: "stars" }, NOW);
    expect(sorted.trending.map(({ name }) => name)).toEqual(["grill-me"]);
  });

  it("sorts filtered results trending first too", async () => {
    await addsFor("mattpocock-skills-tdd", daysAgo(1));

    expect(names(await getDiscoverPage({ tag: "coding" }, NOW))).toEqual([
      "tdd",
      "grill-me",
    ]);
  });
});

describe("Discover's other sorts", () => {
  beforeEach(async () => {
    await addsFor("mattpocock-skills-tdd", daysAgo(1), daysAgo(1));
  });

  it("sorts by most stars, then by name, whatever's trending", async () => {
    expect(names(await getDiscoverPage({ sort: "stars" }, NOW))).toEqual([
      "pdf",
      "grill-me",
      "tdd",
    ]);
  });

  it("sorts newest to the catalog first", async () => {
    expect(names(await getDiscoverPage({ sort: "newest" }, NOW))).toEqual([
      "tdd",
      "pdf",
      "grill-me",
    ]);
    expect(
      names(
        await getDiscoverPage(
          { sort: "newest", source: "someone-skills" },
          NOW,
        ),
      ),
    ).toEqual(["pdf"]);
  });
});

describe("getCatalogItem", () => {
  it("has the text, links and when its source was read", async () => {
    const found = await getCatalogItem("mattpocock-skills-grill-me");

    expect(found).toMatchObject({
      name: "grill-me",
      path: "skills/grill-me",
      content: GRILL_ME,
      license: "MIT",
      url: "https://github.com/x/tree/main/skills/grill-me",
      licenseUrl: "https://github.com/x/blob/main/LICENSE",
      syncedAt: new Date("2026-12-12T06:00:00Z"),
      source: { key: "mattpocock-skills", repo: "mattpocock/skills" },
      author: { name: "Matt Pocock" },
      videos: GRILL_ME_VIDEOS,
      videoCount: 2,
    });
  });

  it("has no videos when none are listed", async () => {
    expect(await getCatalogItem("mattpocock-skills-tdd")).toMatchObject({
      videos: [],
      videoCount: 0,
    });
  });

  it("is null for a hidden item, an item of a hidden source, or none", async () => {
    expect(await getCatalogItem("someone-skills-retired")).toBeNull();
    expect(await getCatalogItem("hidden-skills-secret")).toBeNull();
    expect(await getCatalogItem("nothing")).toBeNull();
  });
});

describe("copyCatalogItemToOwnLibrary", () => {
  it("adds it to the user's own library, saying where it came from", async () => {
    const userId = await newUser();
    const now = new Date("2026-12-13T09:00:00Z");

    const id = await copyCatalogItemToOwnLibrary(
      userId,
      "mattpocock-skills-grill-me",
      now,
    );

    const prompt = await getPrompt(userId, id);
    expect(prompt).toMatchObject({
      title: "grill-me",
      body: "Ask me one question at a time about the plan.",
      description: [
        "Interview me about a plan.",
        "",
        "From mattpocock/skills by Matt Pocock: https://github.com/x/tree/main/skills/grill-me",
        "License: MIT, https://github.com/x/blob/main/LICENSE",
      ].join("\n"),
      workspaceId: null,
      folder: null,
      category: null,
      tags: [],
    });
    const versions = await prisma.promptVersion.findMany({
      where: { promptId: id },
      select: { version: true, note: true, authorId: true },
    });
    expect(versions).toEqual([
      {
        version: 1,
        note: "Copied from mattpocock/skills on Discover",
        authorId: userId,
      },
    ]);
  });

  it("numbers a second copy, as an import does", async () => {
    const userId = await newUser();
    await copyCatalogItemToOwnLibrary(userId, "mattpocock-skills-grill-me");
    const second = await copyCatalogItemToOwnLibrary(
      userId,
      "mattpocock-skills-grill-me",
    );

    expect((await getPrompt(userId, second))?.title).toBe("grill-me (2)");
  });

  it("records the add once per person, keeping the first add's time", async () => {
    const ada = await newUser();
    const grace = await newUser();
    const itemId = "mattpocock-skills-grill-me";

    await copyCatalogItemToOwnLibrary(ada, itemId, daysAgo(10));
    await copyCatalogItemToOwnLibrary(ada, itemId, daysAgo(1));
    await copyCatalogItemToOwnLibrary(grace, itemId, daysAgo(1));

    expect(
      await prisma.catalogAdd.findMany({
        where: { itemId },
        orderBy: { createdAt: "asc" },
        select: { userId: true, createdAt: true },
      }),
    ).toEqual([
      { userId: ada, createdAt: daysAgo(10) },
      { userId: grace, createdAt: daysAgo(1) },
    ]);
    expect(await prisma.prompt.count({ where: { ownerId: ada } })).toBe(2);
    // Ada's first add was too long ago to trend.
    const [grillMe] = (await getDiscoverPage({}, NOW)).trending;
    expect(grillMe).toMatchObject({ name: "grill-me", addsThisWeek: 1 });
  });

  it("won't copy an item whose license keeps it a link", async () => {
    const userId = await newUser();
    await expect(
      copyCatalogItemToOwnLibrary(userId, "mattpocock-skills-tdd"),
    ).rejects.toEqual(new CatalogCopyError("link_only"));
    expect(await prisma.catalogAdd.count({ where: { userId } })).toBe(0);
  });

  it("won't copy what Discover doesn't show", async () => {
    const userId = await newUser();
    await prisma.catalogItem.update({
      where: { id: "mattpocock-skills-grill-me" },
      data: { hiddenAt: new Date() },
    });

    const failure = await copyCatalogItemToOwnLibrary(
      userId,
      "mattpocock-skills-grill-me",
    ).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(CatalogCopyError);
    expect((failure as CatalogCopyError).reason).toBe("not_found");
    expect(await prisma.prompt.count({ where: { ownerId: userId } })).toBe(0);
  });

  it("won't copy text longer than a prompt can be", async () => {
    const userId = await newUser();
    await prisma.catalogItem.update({
      where: { id: "mattpocock-skills-grill-me" },
      data: { content: `---\nname: long\n---\n${"x".repeat(50_001)}` },
    });

    const failure = await copyCatalogItemToOwnLibrary(
      userId,
      "mattpocock-skills-grill-me",
    ).catch((error: unknown) => error);
    expect((failure as CatalogCopyError).reason).toBe("too_long");
  });
});
