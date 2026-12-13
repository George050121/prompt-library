import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";
import { getPrompt } from "@/lib/prompts/service";

import {
  CatalogCopyError,
  copyCatalogItemToOwnLibrary,
  getCatalogItem,
  getDiscoverPage,
} from "./discover";

// Discover (PRO-58), against the test database. The catalog tables hold no
// user data, so each test starts them empty, as the sync's tests do. Matt
// Pocock's skills are in the catalog file, so their author comes from it;
// "someone/skills" isn't, so its author is the repo's owner.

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
      }),
      item("mattpocock-skills", "tdd", {
        description: "Red, green, refactor.",
        tags: ["coding", "testing"],
      }),
      item("someone-skills", "pdf", {
        description: "Fill in PDF forms.",
        tags: ["documents"],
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

const names = (page: Awaited<ReturnType<typeof getDiscoverPage>>) =>
  page.items.map((entry) => entry.name);

describe("getDiscoverPage", () => {
  it("lists what isn't hidden, most stars first, then by name", async () => {
    const page = await getDiscoverPage({});

    expect(names(page)).toEqual(["pdf", "grill-me", "tdd"]);
    expect(page.tags).toEqual(["coding", "documents", "planning", "testing"]);
    expect(page.sources).toEqual([
      { key: "someone-skills", repo: "someone/skills", stars: 5000 },
      { key: "mattpocock-skills", repo: "mattpocock/skills", stars: 900 },
    ]);
  });

  it("gives each item its author, source, stars, license and tags", async () => {
    const [, grillMe] = (await getDiscoverPage({})).items;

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

  it("won't copy an item whose license keeps it a link", async () => {
    const userId = await newUser();
    await expect(
      copyCatalogItemToOwnLibrary(userId, "mattpocock-skills-tdd"),
    ).rejects.toEqual(new CatalogCopyError("link_only"));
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
