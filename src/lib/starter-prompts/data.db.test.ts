import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import {
  createDefaultCategories,
  deleteCategory,
} from "@/lib/categories/service";
import { prisma } from "@/lib/db";
import { importLibrary } from "@/lib/import-export/service";
import { findVariables } from "@/lib/prompts/variables";

import {
  STARTER_FOLDER,
  STARTER_PROMPT_COUNT,
  starterBundle,
  starterBundleAt,
} from "./data";

// Runs against the test database (see vitest.config.mts). Every test gets a new
// user with the default categories, as sign-up gives them, and no prompts.
// The action that adds the starter prompts is this import plus the session.

const userIds: string[] = [];
let owner: string;

beforeEach(async () => {
  const user = await prisma.user.create({
    data: {
      name: "Starter tester",
      email: `starter-${randomUUID()}@example.test`,
    },
  });
  userIds.push(user.id);
  owner = user.id;
  await createDefaultCategories(owner);
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

// As the action adds them.
const addStarterPrompts = () => {
  const now = new Date();
  return importLibrary(owner, starterBundleAt(now), "skip", now);
};

describe("adding the starter prompts", () => {
  it("fills an empty library, organized into folders", async () => {
    const result = await addStarterPrompts();
    expect(result).toMatchObject({
      created: STARTER_PROMPT_COUNT,
      skipped: 0,
      folders: 7,
      categories: 0,
    });

    const top = await prisma.folder.findFirstOrThrow({
      where: { ownerId: owner, name: STARTER_FOLDER, parentId: null },
      include: { children: { orderBy: { sortOrder: "asc" } } },
    });
    expect(top.children.map((folder) => folder.name)).toEqual([
      "Writing",
      "Work",
      "Coding",
      "Learning",
      "Planning",
      "Career",
    ]);

    const prompt = await prisma.prompt.findFirstOrThrow({
      where: { ownerId: owner, title: "Debug an error" },
      include: {
        folder: true,
        category: true,
        tags: { include: { tag: true } },
        versions: true,
      },
    });
    expect(prompt.folder?.name).toBe("Coding");
    expect(prompt.folder?.parentId).toBe(top.id);
    expect(prompt.category?.name).toBe("Coding");
    expect(prompt.tags.map(({ tag }) => tag.name)).toEqual(["debugging"]);
    // Ready to fill in: its first version is the text, with its variables.
    expect(prompt.versions).toHaveLength(1);
    expect(findVariables(prompt.body).map((v) => v.name)).toEqual([
      "error",
      "code",
      "goal",
      "stack",
    ]);
  });

  it("lists them in order, writing first, sorted by last updated", async () => {
    await addStarterPrompts();
    const listed = await prisma.prompt.findMany({
      where: { ownerId: owner },
      orderBy: { updatedAt: "desc" },
      select: { title: true },
    });
    expect(listed.map((prompt) => prompt.title)).toEqual(
      starterBundle.prompts.map((prompt) => prompt.title),
    );
  });

  it("skips the ones already there when added again", async () => {
    await addStarterPrompts();
    await prisma.prompt.deleteMany({
      where: { ownerId: owner, title: "Plan a trip" },
    });

    const again = await addStarterPrompts();
    expect(again).toMatchObject({
      created: 1,
      skipped: STARTER_PROMPT_COUNT - 1,
      folders: 0,
    });
    expect(await prisma.prompt.count({ where: { ownerId: owner } })).toBe(
      STARTER_PROMPT_COUNT,
    );
    expect(await prisma.folder.count({ where: { ownerId: owner } })).toBe(7);
  });

  it("brings back a default category someone deleted, in its color", async () => {
    const coding = await prisma.category.findFirstOrThrow({
      where: { ownerId: owner, name: "Coding" },
    });
    await deleteCategory(owner, coding.id);

    const result = await addStarterPrompts();
    expect(result.categories).toBe(1);
    const restored = await prisma.category.findFirstOrThrow({
      where: { ownerId: owner, name: "Coding" },
    });
    expect(restored.color).toBe(coding.color);
  });
});
