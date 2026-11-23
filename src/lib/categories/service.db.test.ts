import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";

import { DEFAULT_CATEGORIES } from "./defaults";
import {
  CategoryNameTakenError,
  CategoryNotFoundError,
  createCategory,
  createDefaultCategories,
  deleteCategory,
  getCategory,
  listCategories,
  nextColor,
  updateCategory,
} from "./service";

// Runs against the test database (see vitest.config.mts). Every test gets a new
// user with no categories.

const userIds: string[] = [];
let owner: string;

async function createUser() {
  const user = await prisma.user.create({
    data: {
      name: "Category tester",
      email: `categories-${randomUUID()}@example.test`,
    },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  owner = await createUser();
});

afterAll(async () => {
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

async function addPrompt(
  categoryId: string | null,
  { trashed = false }: { trashed?: boolean } = {},
) {
  return prisma.prompt.create({
    data: {
      ownerId: owner,
      title: "A prompt",
      body: "Text",
      categoryId,
      deletedAt: trashed ? new Date() : null,
      versions: { create: { version: 1, title: "A prompt", body: "Text" } },
    },
  });
}

describe("createCategory", () => {
  it("adds categories at the end, each with a color no other one has", async () => {
    const a = await createCategory(owner, { name: "Data" });
    const b = await createCategory(owner, { name: "Docs" });
    const c = await createCategory(owner, { name: "Ops", color: "gray" });
    expect([a.sortOrder, b.sortOrder, c.sortOrder]).toEqual([0, 1, 2]);
    expect(a.color).not.toBe(b.color);
    expect(c.color).toBe("gray");
  });

  it("rejects a name that's taken, ignoring case", async () => {
    await createCategory(owner, { name: "Writing" });
    await expect(createCategory(owner, { name: "writing" })).rejects.toThrow(
      CategoryNameTakenError,
    );
    // Another user can use it.
    const someoneElse = await createUser();
    await expect(
      createCategory(someoneElse, { name: "Writing" }),
    ).resolves.toMatchObject({ name: "Writing" });
  });
});

describe("updateCategory", () => {
  it("renames and recolors, and allows changing only the case", async () => {
    const writing = await createCategory(owner, { name: "Writing" });
    await createCategory(owner, { name: "Coding" });

    await expect(
      updateCategory(owner, writing.id, { name: "CODING" }),
    ).rejects.toThrow(CategoryNameTakenError);
    await expect(
      updateCategory(owner, writing.id, { name: "WRITING" }),
    ).resolves.toMatchObject({ name: "WRITING" });
    await expect(
      updateCategory(owner, writing.id, { color: "teal" }),
    ).resolves.toMatchObject({ name: "WRITING", color: "teal" });
  });

  it("can't change another user's category", async () => {
    const someoneElse = await createUser();
    const theirs = await createCategory(someoneElse, { name: "Theirs" });
    await expect(
      updateCategory(owner, theirs.id, { name: "Mine" }),
    ).rejects.toThrow(CategoryNotFoundError);
    expect(await getCategory(owner, theirs.id)).toBeNull();
  });
});

describe("deleteCategory", () => {
  it("leaves its prompts with no category, without counting as an edit", async () => {
    const writing = await createCategory(owner, { name: "Writing" });
    const prompt = await addPrompt(writing.id);
    await addPrompt(writing.id, { trashed: true });

    expect(await deleteCategory(owner, writing.id)).toEqual({ prompts: 1 });
    expect(await getCategory(owner, writing.id)).toBeNull();
    const after = await prisma.prompt.findUniqueOrThrow({
      where: { id: prompt.id },
    });
    expect(after.categoryId).toBeNull();
    expect(after.updatedAt).toEqual(prompt.updatedAt);
  });

  it("can't delete another user's category", async () => {
    const someoneElse = await createUser();
    const theirs = await createCategory(someoneElse, { name: "Theirs" });
    await expect(deleteCategory(owner, theirs.id)).rejects.toThrow(
      CategoryNotFoundError,
    );
  });
});

describe("listCategories", () => {
  it("lists the owner's categories in order with prompt counts, leaving out the trash", async () => {
    const b = await createCategory(owner, { name: "Bravo" });
    const a = await createCategory(owner, { name: "Alpha" });
    await addPrompt(a.id);
    await addPrompt(a.id);
    await addPrompt(a.id, { trashed: true });
    const someoneElse = await createUser();
    await createCategory(someoneElse, { name: "Theirs" });

    expect(
      (await listCategories(owner)).map(({ name, promptCount }) => ({
        name,
        promptCount,
      })),
    ).toEqual([
      { name: b.name, promptCount: 0 },
      { name: a.name, promptCount: 2 },
    ]);
  });
});

describe("createDefaultCategories", () => {
  it("gives a new user the defaults, once", async () => {
    await createDefaultCategories(owner);
    await createDefaultCategories(owner);
    expect(
      (await listCategories(owner)).map(({ name, color }) => ({ name, color })),
    ).toEqual(DEFAULT_CATEGORIES);
  });

  it("leaves a user who already has categories alone", async () => {
    await createCategory(owner, { name: "Mine" });
    await createDefaultCategories(owner);
    expect((await listCategories(owner)).map((c) => c.name)).toEqual(["Mine"]);
  });
});

describe("nextColor", () => {
  it("picks the first color not in use, then the least used", () => {
    expect(nextColor([])).toBe("blue");
    expect(nextColor(["blue", "violet"])).toBe("amber");
    const allOnce = [
      "blue",
      "violet",
      "amber",
      "emerald",
      "pink",
      "red",
      "orange",
      "teal",
      "indigo",
    ];
    expect(nextColor([...allOnce, "blue"])).toBe("violet");
  });
});
