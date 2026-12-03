import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createCategory } from "@/lib/categories/service";
import { prisma } from "@/lib/db";
import { createFolder } from "@/lib/folders/service";
import {
  createPrompt,
  deletePrompt,
  getPrompt,
  PromptNotFoundError,
  recordPromptUse,
  setPromptFavorite,
  updatePrompt,
} from "@/lib/prompts/service";
import {
  acceptInvite,
  createInvite,
  createWorkspace,
} from "@/lib/workspaces/service";

import { copyToOwnLibrary } from "./service";

// Copying a workspace's prompt to your own library (PRO-53). Runs against the
// test database. Every test gets new users: Ada makes the "Design team"
// workspace and a prompt in it, and Grace joins.

const userIds: string[] = [];
let ada: string;
let grace: string;
let team: string;
let brief: string;

async function newUser(name: string) {
  const user = await prisma.user.create({
    data: { name, email: `copy-${randomUUID()}@example.test` },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  ada = await newUser("Ada");
  grace = await newUser("Grace");
  ({ id: team } = await createWorkspace(ada, { name: "Design team" }));
  const { token } = await createInvite(ada, team);
  await acceptInvite(grace, token);

  const briefs = await createCategory(ada, {
    name: "Briefs",
    color: "teal",
    workspaceId: team,
  });
  ({ id: brief } = await createPrompt(ada, {
    workspaceId: team,
    title: "Team brief",
    body: "Write a brief about {{topic}}.\n\nKeep it short.",
    description: "For kickoffs",
    categoryId: briefs.id,
    newTags: ["email", "draft"],
  }));
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.workspace.deleteMany({ where: { members: { none: {} } } });
  await prisma.$disconnect();
});

/** The user's own categories and tags, by name. */
async function ownLabels(userId: string) {
  const [categories, tags] = await Promise.all([
    prisma.category.findMany({
      where: { ownerId: userId },
      select: { id: true, name: true, color: true, createdById: true },
      orderBy: { name: "asc" },
    }),
    prisma.tag.findMany({
      where: { ownerId: userId },
      select: { id: true, name: true, createdById: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return { categories, tags };
}

describe("copying a workspace's prompt to your own library", () => {
  it("copies its text, description, category and tags, unfiled, with one version", async () => {
    const id = await copyToOwnLibrary(grace, brief);

    const copy = await getPrompt(grace, id);
    expect(copy).toMatchObject({
      workspaceId: null,
      title: "Team brief",
      body: "Write a brief about {{topic}}.\n\nKeep it short.",
      description: "For kickoffs",
      folder: null,
      category: { name: "Briefs", color: "teal" },
      tags: [{ name: "draft" }, { name: "email" }],
      versionCount: 1,
    });
    expect(
      await prisma.prompt.findUniqueOrThrow({
        where: { id },
        select: { ownerId: true, workspaceId: true, createdById: true },
      }),
    ).toEqual({ ownerId: grace, workspaceId: null, createdById: grace });

    // Its first version says where it came from, and Grace made it.
    expect(
      await prisma.promptVersion.findMany({
        where: { promptId: id },
        select: {
          version: true,
          title: true,
          body: true,
          source: true,
          note: true,
          authorId: true,
        },
      }),
    ).toEqual([
      {
        version: 1,
        title: "Team brief",
        body: "Write a brief about {{topic}}.\n\nKeep it short.",
        source: "MANUAL",
        note: "Copied from Design team",
        authorId: grace,
      },
    ]);
  });

  it("uses the user's category and tags with the same names, and creates the ones they don't have", async () => {
    const mine = await createCategory(grace, {
      name: "briefs",
      color: "orange",
    });
    await createPrompt(grace, {
      title: "Mine",
      body: "x",
      newTags: ["email"],
    });
    const before = await ownLabels(grace);

    const id = await copyToOwnLibrary(grace, brief);

    const copy = await getPrompt(grace, id);
    // Category names are matched without case; the user's keeps its color.
    expect(copy?.category).toEqual({
      id: mine.id,
      name: "briefs",
      color: "orange",
    });
    const after = await ownLabels(grace);
    expect(after.categories).toEqual(before.categories);
    const email = before.tags.find((tag) => tag.name === "email")!;
    const draft = after.tags.find((tag) => tag.name === "draft")!;
    expect(after.tags).toEqual([
      { id: draft.id, name: "draft", createdById: grace },
      email,
    ]);
    expect(copy?.tags).toEqual([
      { id: draft.id, name: "draft" },
      { id: email.id, name: "email" },
    ]);
  });

  it("creates a category the user doesn't have, in the same color", async () => {
    const id = await copyToOwnLibrary(grace, brief);
    const { categories } = await ownLabels(grace);
    expect(categories).toEqual([
      {
        id: expect.any(String),
        name: "Briefs",
        color: "teal",
        createdById: grace,
      },
    ]);
    expect((await getPrompt(grace, id))?.category?.id).toBe(categories[0]!.id);
  });

  it("copies a prompt with no category, tags or description", async () => {
    const { id: plain } = await createPrompt(ada, {
      workspaceId: team,
      title: "Plain",
      body: "Just text.",
    });
    const copy = await getPrompt(grace, await copyToOwnLibrary(grace, plain));
    expect(copy).toMatchObject({
      title: "Plain",
      description: null,
      category: null,
      tags: [],
    });
    expect(await ownLabels(grace)).toEqual({ categories: [], tags: [] });
  });

  it("numbers the title if the user has it already among their unfiled prompts", async () => {
    // The same title in a folder doesn't count: the copy is unfiled.
    const folder = await createFolder(grace, { name: "Work" });
    await createPrompt(grace, {
      title: "Team brief",
      body: "x",
      folderId: folder.id,
    });
    const first = await getPrompt(grace, await copyToOwnLibrary(grace, brief));
    expect(first?.title).toBe("Team brief");

    const second = await getPrompt(grace, await copyToOwnLibrary(grace, brief));
    expect(second?.title).toBe("Team brief (2)");
    const versions = await prisma.promptVersion.findMany({
      where: { promptId: second!.id },
      select: { title: true },
    });
    expect(versions).toEqual([{ title: "Team brief (2)" }]);
  });

  it("doesn't bring the original's favorites or uses", async () => {
    await setPromptFavorite(grace, brief, true);
    await recordPromptUse(grace, brief);

    const copy = await getPrompt(grace, await copyToOwnLibrary(grace, brief));
    expect(copy).toMatchObject({
      isFavorite: false,
      usageCount: 0,
      lastUsedAt: null,
    });
  });

  it("makes a copy that's independent of the original", async () => {
    const id = await copyToOwnLibrary(grace, brief);

    await updatePrompt(grace, id, { body: "My own brief.", tagIds: [] });
    expect(await getPrompt(ada, brief)).toMatchObject({
      body: "Write a brief about {{topic}}.\n\nKeep it short.",
      tags: [{ name: "draft" }, { name: "email" }],
      versionCount: 1,
    });

    await updatePrompt(ada, brief, { title: "Team brief v2" });
    await deletePrompt(ada, brief);
    expect(await getPrompt(grace, id)).toMatchObject({
      title: "Team brief",
      body: "My own brief.",
      versionCount: 2,
    });
  });
});

describe("what can be copied", () => {
  it("only a workspace's prompt the user can see, not in the trash", async () => {
    const outsider = await newUser("Bob");
    await expect(copyToOwnLibrary(outsider, brief)).rejects.toThrow(
      PromptNotFoundError,
    );

    // A prompt in their own library is theirs already: Duplicate copies it.
    const own = await createPrompt(grace, { title: "Mine", body: "x" });
    await expect(copyToOwnLibrary(grace, own.id)).rejects.toThrow(
      PromptNotFoundError,
    );

    await deletePrompt(ada, brief);
    await expect(copyToOwnLibrary(grace, brief)).rejects.toThrow(
      PromptNotFoundError,
    );
    await expect(copyToOwnLibrary(grace, "no-such-prompt")).rejects.toThrow(
      PromptNotFoundError,
    );

    // Nothing was added to anyone's library.
    expect(
      await prisma.prompt.count({
        where: { ownerId: { in: [outsider, grace] }, title: "Team brief" },
      }),
    ).toBe(0);
    expect(await ownLabels(outsider)).toEqual({ categories: [], tags: [] });
  });

  it("stops once the user leaves the workspace", async () => {
    await prisma.workspaceMember.deleteMany({
      where: { workspaceId: team, userId: grace },
    });
    await expect(copyToOwnLibrary(grace, brief)).rejects.toThrow(
      PromptNotFoundError,
    );
  });
});
