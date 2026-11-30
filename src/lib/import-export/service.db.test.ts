import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createCategory } from "@/lib/categories/service";
import { prisma } from "@/lib/db";
import { createFolder } from "@/lib/folders/service";
import { createPrompt, deletePrompt } from "@/lib/prompts/service";

import {
  IMPORT_NOTE,
  type ImportBundle,
  importBundleSchema,
  type ImportPrompt,
  type LibraryFile,
} from "./format";
import { exportLibrary, importLibrary, previewImport } from "./service";

// Runs against the test database (see vitest.config.mts). Every test gets a new
// user with an empty library.

const userIds: string[] = [];
let owner: string;

async function createUser() {
  const user = await prisma.user.create({
    data: {
      name: "Import tester",
      email: `import-${randomUUID()}@example.test`,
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

/** A library with nested and empty folders, unused categories and tags, and the trash. */
async function buildLibrary(ownerId: string) {
  const work = await createFolder(ownerId, { name: "Work" });
  const emails = await createFolder(ownerId, {
    name: "Emails",
    parentId: work.id,
  });
  const personal = await createFolder(ownerId, { name: "Personal" });
  await createFolder(ownerId, { name: "Archive", parentId: personal.id });
  const writing = await createCategory(ownerId, {
    name: "Writing",
    color: "blue",
  });
  await createCategory(ownerId, { name: "Unused", color: "red" });

  await createPrompt(ownerId, {
    title: "Follow up",
    body: "Hi {{name}},\n\nJust checking in.\n",
    description: "A gentle nudge",
    folderId: emails.id,
    categoryId: writing.id,
    newTags: ["email", "quick-win"],
    isFavorite: true,
  });
  await createPrompt(ownerId, { title: "Unfiled idea", body: "Brainstorm" });
  await createPrompt(ownerId, {
    title: "Weekly plan",
    body: "Plan my week",
    folderId: personal.id,
    newTags: ["planning"],
  });
  const trashed = await createPrompt(ownerId, {
    title: "Old draft",
    body: "Gone",
    newTags: ["unused-tag"],
  });
  await deletePrompt(ownerId, trashed.id);
}

/** A file without the moment it was made, to compare two exports. */
const contents = (file: LibraryFile) => ({ ...file, exportedAt: null });

/** A file as the import route reads it. */
const bundleOf = (file: LibraryFile): ImportBundle =>
  importBundleSchema.parse(JSON.parse(JSON.stringify(file)));

const prompt = (fields: Partial<ImportPrompt> & { title: string }) =>
  ({ body: "Imported text", ...fields }) as ImportPrompt;

describe("exportLibrary", () => {
  it("exports every folder, category and tag, and the prompts not in the trash", async () => {
    await buildLibrary(owner);
    const file = (await exportLibrary(owner))!;

    expect(file).toMatchObject({ format: "prompt-library", version: 1 });
    expect(file.folders).toEqual([
      ["Work"],
      ["Work", "Emails"],
      ["Personal"],
      ["Personal", "Archive"],
    ]);
    expect(file.categories).toEqual([
      { name: "Writing", color: "blue" },
      { name: "Unused", color: "red" },
    ]);
    expect(file.tags).toEqual(["email", "planning", "quick-win", "unused-tag"]);
    expect(file.prompts.map((p) => p.title)).toEqual([
      "Follow up",
      "Unfiled idea",
      "Weekly plan",
    ]);
    expect(file.prompts[0]).toMatchObject({
      body: "Hi {{name}},\n\nJust checking in.\n",
      description: "A gentle nudge",
      folder: ["Work", "Emails"],
      category: "Writing",
      tags: ["email", "quick-win"],
      isFavorite: true,
    });
    expect(file.prompts[1]).toMatchObject({
      folder: null,
      category: null,
      tags: [],
      isFavorite: false,
    });
  });

  it("exports a folder from that folder down, with what its prompts use", async () => {
    await buildLibrary(owner);
    const work = await prisma.folder.findFirstOrThrow({
      where: { ownerId: owner, name: "Work" },
    });
    const file = (await exportLibrary(owner, { folderId: work.id }))!;
    expect(file.folders).toEqual([["Work"], ["Work", "Emails"]]);
    expect(file.categories).toEqual([{ name: "Writing", color: "blue" }]);
    expect(file.tags).toEqual(["email", "quick-win"]);
    expect(file.prompts.map((p) => p.title)).toEqual(["Follow up"]);

    const emails = await prisma.folder.findFirstOrThrow({
      where: { ownerId: owner, name: "Emails" },
    });
    const sub = (await exportLibrary(owner, { folderId: emails.id }))!;
    expect(sub.folders).toEqual([["Emails"]]);
    expect(sub.prompts[0]!.folder).toEqual(["Emails"]);
  });

  it("doesn't export a folder that isn't the owner's", async () => {
    const other = await createUser();
    const folder = await createFolder(other, { name: "Theirs" });
    expect(await exportLibrary(owner, { folderId: folder.id })).toBeNull();
    expect(await exportLibrary(owner, { folderId: "missing" })).toBeNull();
  });
});

describe("importLibrary", () => {
  it("reproduces an exported library in an empty one", async () => {
    await buildLibrary(owner);
    const exported = (await exportLibrary(owner))!;

    const copy = await createUser();
    const result = await importLibrary(copy, bundleOf(exported), "skip");
    expect(result).toEqual({
      created: 3,
      renamed: 0,
      replaced: 0,
      unchanged: 0,
      skipped: 0,
      folders: 4,
      categories: 2,
      tags: 4,
    });
    expect(contents((await exportLibrary(copy))!)).toEqual(contents(exported));

    const versions = await prisma.promptVersion.findMany({
      where: { prompt: { ownerId: copy } },
    });
    expect(versions).toHaveLength(3);
    expect(versions.every((v) => v.version === 1 && v.note === IMPORT_NOTE));
  });

  it("matches every prompt to itself when a library is imported into itself", async () => {
    await buildLibrary(owner);
    const bundle = bundleOf((await exportLibrary(owner))!);

    const skipped = await importLibrary(owner, bundle, "skip");
    expect(skipped).toMatchObject({ created: 0, skipped: 3, folders: 0 });
    const replaced = await importLibrary(owner, bundle, "replace");
    expect(replaced).toMatchObject({ replaced: 0, unchanged: 3 });
    expect(
      await prisma.prompt.count({ where: { ownerId: owner, deletedAt: null } }),
    ).toBe(3);
  });

  it("uses folders, categories and tags the library has, whatever their case", async () => {
    const work = await createFolder(owner, { name: "work" });
    await createFolder(owner, { name: "Notes", parentId: work.id });
    await createCategory(owner, { name: "writing", color: "violet" });

    const result = await importLibrary(
      owner,
      {
        folders: [["Work", "Emails"]],
        categories: [{ name: "Writing", color: "blue" }],
        tags: [],
        prompts: [
          prompt({
            title: "Hello",
            folder: ["WORK", "emails"],
            category: "WRITING",
            tags: ["greeting"],
          }),
        ],
      },
      "skip",
    );
    expect(result).toMatchObject({ folders: 1, categories: 0, tags: 1 });

    const folders = await prisma.folder.findMany({
      where: { ownerId: owner },
      orderBy: { sortOrder: "asc" },
    });
    const emails = folders.find((folder) => folder.name === "Emails")!;
    // It goes after the folders already there.
    expect(emails).toMatchObject({ parentId: work.id, sortOrder: 1 });
    const category = await prisma.category.findFirstOrThrow({
      where: { ownerId: owner },
    });
    // The category keeps its color.
    expect(category).toMatchObject({ name: "writing", color: "violet" });
    const imported = await prisma.prompt.findFirstOrThrow({
      where: { ownerId: owner },
      include: { tags: { include: { tag: true } } },
    });
    expect(imported).toMatchObject({
      folderId: emails.id,
      categoryId: category.id,
    });
    expect(imported.tags.map(({ tag }) => tag.name)).toEqual(["greeting"]);
  });

  it("gives new categories a color when the file has none", async () => {
    await createCategory(owner, { name: "First", color: "blue" });
    await importLibrary(
      owner,
      {
        folders: [],
        categories: [{ name: "Second" }],
        tags: [],
        prompts: [prompt({ title: "T", category: "Third" })],
      },
      "skip",
    );
    const categories = await prisma.category.findMany({
      where: { ownerId: owner },
      orderBy: { sortOrder: "asc" },
    });
    expect(categories.map((c) => [c.name, c.color, c.sortOrder])).toEqual([
      ["First", "blue", 0],
      ["Second", "violet", 1],
      ["Third", "amber", 2],
    ]);
  });

  describe("prompts whose title is already in their folder", () => {
    let workId: string;
    let summarizeId: string;

    beforeEach(async () => {
      workId = (await createFolder(owner, { name: "Work" })).id;
      summarizeId = (
        await createPrompt(owner, {
          title: "Summarize",
          body: "Old text",
          folderId: workId,
          newTags: ["old"],
          description: "Keep me",
        })
      ).id;
      await createPrompt(owner, { title: "Summarize", body: "Unfiled" });
    });

    const bundle: ImportBundle = {
      folders: [],
      categories: [],
      tags: [],
      prompts: [
        prompt({ title: "summarize", folder: ["Work"], tags: ["new"] }),
        prompt({ title: "Summarize" }),
        prompt({ title: "Summarize", folder: ["Elsewhere"] }),
      ],
    };

    it("previews them without changing anything", async () => {
      const preview = await previewImport(owner, bundle);
      expect(preview).toEqual({
        duplicates: [
          { index: 0, title: "Summarize" },
          { index: 1, title: "Summarize" },
        ],
        newFolders: [["Elsewhere"]],
        newCategories: [],
        newTags: ["new"],
      });
      expect(await prisma.folder.count({ where: { ownerId: owner } })).toBe(1);
    });

    it("skips them", async () => {
      const result = await importLibrary(owner, bundle, "skip");
      expect(result).toMatchObject({ created: 1, skipped: 2 });
    });

    it("imports them with a number added", async () => {
      const result = await importLibrary(owner, bundle, "rename");
      expect(result).toMatchObject({ created: 3, renamed: 2 });
      const titles = await prisma.prompt.findMany({
        where: { ownerId: owner, folderId: workId },
        select: { title: true },
        orderBy: { title: "asc" },
      });
      expect(titles.map((p) => p.title)).toEqual([
        "Summarize",
        "summarize (2)",
      ]);
      expect(
        await prisma.prompt.count({
          where: { ownerId: owner, title: "Summarize (2)", folderId: null },
        }),
      ).toBe(1);
    });

    it("replaces them, keeping the old text in history", async () => {
      const result = await importLibrary(owner, bundle, "replace");
      expect(result).toMatchObject({ created: 1, replaced: 2 });

      const replaced = await prisma.prompt.findUniqueOrThrow({
        where: { id: summarizeId },
        include: {
          tags: { include: { tag: true } },
          versions: { orderBy: { version: "asc" } },
        },
      });
      expect(replaced).toMatchObject({
        title: "summarize",
        body: "Imported text",
        // Details the import doesn't give stay as they were.
        description: "Keep me",
      });
      expect(replaced.tags.map(({ tag }) => tag.name)).toEqual(["new"]);
      expect(replaced.versions.map((v) => [v.body, v.note])).toEqual([
        ["Old text", null],
        ["Imported text", IMPORT_NOTE],
      ]);
    });
  });

  it("keeps the file's dates on new prompts, but none in the future", async () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    await importLibrary(
      owner,
      {
        folders: [],
        categories: [],
        tags: [],
        prompts: [
          prompt({
            title: "Dated",
            createdAt: "2025-01-01T00:00:00.000Z",
            updatedAt: "2025-06-01T00:00:00.000Z",
          }),
          prompt({ title: "Future", updatedAt: "2030-01-01T00:00:00.000Z" }),
          prompt({ title: "Undated" }),
        ],
      },
      "skip",
      now,
    );
    const rows = await prisma.prompt.findMany({
      where: { ownerId: owner },
      include: { versions: true },
      orderBy: { title: "asc" },
    });
    expect(
      rows.map((row) => [
        row.title,
        row.createdAt.toISOString(),
        row.updatedAt.toISOString(),
        row.versions[0]!.createdAt.toISOString(),
      ]),
    ).toEqual([
      [
        "Dated",
        "2025-01-01T00:00:00.000Z",
        "2025-06-01T00:00:00.000Z",
        "2025-06-01T00:00:00.000Z",
      ],
      ["Future", now.toISOString(), now.toISOString(), now.toISOString()],
      ["Undated", now.toISOString(), now.toISOString(), now.toISOString()],
    ]);
  });

  it("changes nothing if any of it fails", async () => {
    await expect(
      importLibrary(
        owner,
        {
          folders: [["New folder"]],
          categories: [],
          tags: ["new-tag"],
          // Postgres can't store a NUL character, so the second prompt fails.
          prompts: [prompt({ title: "Fine" }), prompt({ title: "Bad\u0000" })],
        },
        "skip",
      ),
    ).rejects.toThrow();
    expect(await prisma.folder.count({ where: { ownerId: owner } })).toBe(0);
    expect(await prisma.tag.count({ where: { ownerId: owner } })).toBe(0);
    expect(await prisma.prompt.count({ where: { ownerId: owner } })).toBe(0);
  });
});
