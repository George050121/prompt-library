import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { prisma } from "@/lib/db";

import { listPromptsSchema, PROMPT_LIMITS } from "./schemas";
import {
  addTagToPrompts,
  copyTitle,
  createPrompt,
  deletePrompt,
  deletePromptForever,
  deletePrompts,
  duplicatePrompt,
  getPrompt,
  getPromptDetails,
  getPromptFormOptions,
  getLibrarySort,
  getPromptHistory,
  InvalidReferenceError,
  listPrompts,
  listTrash,
  movePrompts,
  PromptNotFoundError,
  purgeExpiredTrash,
  recordPromptUse,
  restorePrompt,
  restorePrompts,
  restoreVersion,
  setLibrarySort,
  setPromptFavorite,
  setPromptsCategory,
  updatePrompt,
} from "./service";
import { TRASH_DAYS } from "./trash";

// Runs against the test database (see vitest.config.mts). Each run creates its
// own users, so tests don't depend on what's already there.

type Fixture = Awaited<ReturnType<typeof createUserWithLibrary>>;
let alice: Fixture;
let bob: Fixture;

async function createUserWithLibrary(name: string) {
  const user = await prisma.user.create({
    data: { name, email: `${name.toLowerCase()}-${randomUUID()}@example.test` },
  });
  const folder = await prisma.folder.create({
    data: { ownerId: user.id, name: "Work" },
  });
  const category = await prisma.category.create({
    data: { ownerId: user.id, name: "Writing", color: "blue" },
  });
  const [tagA, tagB] = await Promise.all(
    ["email", "summary"].map((tagName) =>
      prisma.tag.create({ data: { ownerId: user.id, name: tagName } }),
    ),
  );
  return { user, folder, category, tagA: tagA!, tagB: tagB! };
}

const list = (ownerId: string, params: object = {}) =>
  listPrompts(ownerId, listPromptsSchema.parse(params));

beforeAll(async () => {
  alice = await createUserWithLibrary("Alice");
  bob = await createUserWithLibrary("Bob");
});

afterAll(async () => {
  // Deleting the users removes everything they own.
  await prisma.user.deleteMany({
    where: { id: { in: [alice.user.id, bob.user.id] } },
  });
  await prisma.$disconnect();
});

describe("createPrompt", () => {
  it("saves the prompt with its first version, folder, category and tags", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Follow-up email",
      body: "Write a follow-up to {{name}}.",
      description: "After meetings",
      folderId: alice.folder.id,
      categoryId: alice.category.id,
      tagIds: [alice.tagB.id, alice.tagA.id],
      note: "First draft",
    });

    expect(prompt).toMatchObject({
      title: "Follow-up email",
      body: "Write a follow-up to {{name}}.",
      description: "After meetings",
      folder: { id: alice.folder.id, name: "Work" },
      category: { id: alice.category.id, name: "Writing", color: "blue" },
      isFavorite: false,
      versionCount: 1,
    });
    // Tags come back sorted by name.
    expect(prompt.tags.map((tag) => tag.name)).toEqual(["email", "summary"]);
    // The owner's ID isn't exposed.
    expect(prompt).not.toHaveProperty("ownerId");

    const versions = await prisma.promptVersion.findMany({
      where: { promptId: prompt.id },
    });
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({
      version: 1,
      title: "Follow-up email",
      source: "MANUAL",
      note: "First draft",
    });
  });

  it.each([
    ["folderId", () => ({ folderId: bob.folder.id })],
    ["categoryId", () => ({ categoryId: bob.category.id })],
    ["tagIds", () => ({ tagIds: [alice.tagA.id, bob.tagA.id] })],
  ] as const)("rejects another user's %s", async (field, refs) => {
    const attempt = createPrompt(alice.user.id, {
      title: "t",
      body: "b",
      ...refs(),
    });

    await expect(attempt).rejects.toBeInstanceOf(InvalidReferenceError);
    await expect(attempt).rejects.toMatchObject({ field });
  });

  it("rejects a folder that doesn't exist", async () => {
    await expect(
      createPrompt(alice.user.id, {
        title: "t",
        body: "b",
        folderId: "no-such-folder",
      }),
    ).rejects.toMatchObject({ field: "folderId" });
  });
});

describe("getPrompt", () => {
  it("returns the owner's prompt and hides it from everyone else", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Private",
      body: "secret",
    });

    expect(await getPrompt(alice.user.id, prompt.id)).toMatchObject({
      title: "Private",
    });
    expect(await getPrompt(bob.user.id, prompt.id)).toBeNull();
    expect(await getPrompt(alice.user.id, "no-such-prompt")).toBeNull();
  });
});

describe("updatePrompt", () => {
  it("saves a new version when the title or body changes", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Draft",
      body: "v1",
    });

    const updated = await updatePrompt(alice.user.id, prompt.id, {
      body: "v2",
      note: "Clearer wording",
    });

    expect(updated).toMatchObject({
      title: "Draft",
      body: "v2",
      versionCount: 2,
    });
    const latest = await prisma.promptVersion.findFirst({
      where: { promptId: prompt.id },
      orderBy: { version: "desc" },
    });
    expect(latest).toMatchObject({
      version: 2,
      title: "Draft",
      body: "v2",
      note: "Clearer wording",
    });
  });

  it("doesn't create a version when only the folder, tags or favorite change", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Organize me",
      body: "same",
      tagIds: [alice.tagA.id],
    });

    const updated = await updatePrompt(alice.user.id, prompt.id, {
      folderId: alice.folder.id,
      tagIds: [alice.tagB.id],
      isFavorite: true,
      body: "same",
    });

    expect(updated).toMatchObject({
      folder: { id: alice.folder.id },
      isFavorite: true,
    });
    expect(updated.tags.map((tag) => tag.name)).toEqual(["summary"]);
    expect(updated.versionCount).toBe(1);
  });

  it("clears the folder with null", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Filed",
      body: "b",
      folderId: alice.folder.id,
    });
    const updated = await updatePrompt(alice.user.id, prompt.id, {
      folderId: null,
    });
    expect(updated.folder).toBeNull();
  });

  it("won't touch another user's prompt", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Mine",
      body: "original",
    });

    await expect(
      updatePrompt(bob.user.id, prompt.id, { body: "hijacked" }),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
    expect(await getPrompt(alice.user.id, prompt.id)).toMatchObject({
      body: "original",
    });
  });

  it("won't let the owner move a prompt into another user's folder", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Stay",
      body: "b",
    });
    await expect(
      updatePrompt(alice.user.id, prompt.id, { folderId: bob.folder.id }),
    ).rejects.toMatchObject({ field: "folderId" });
  });
});

describe("deletePrompt", () => {
  it("moves the prompt to the trash", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Trash me",
      body: "b",
    });

    await deletePrompt(alice.user.id, prompt.id);

    expect(await getPrompt(alice.user.id, prompt.id)).toBeNull();
    const row = await prisma.prompt.findUnique({ where: { id: prompt.id } });
    expect(row?.deletedAt).toBeInstanceOf(Date);
    // Already in the trash: deleting again is "not found".
    await expect(deletePrompt(alice.user.id, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    // Trashed prompts can't be edited either.
    await expect(
      updatePrompt(alice.user.id, prompt.id, { title: "Back" }),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
  });

  it("won't delete another user's prompt", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Keep",
      body: "b",
    });

    await expect(deletePrompt(bob.user.id, prompt.id)).rejects.toBeInstanceOf(
      PromptNotFoundError,
    );
    expect(await getPrompt(alice.user.id, prompt.id)).not.toBeNull();
  });
});

describe("listPrompts", () => {
  let carol: Fixture;

  beforeAll(async () => {
    carol = await createUserWithLibrary("Carol");
    const make = (title: string, extra: object = {}) =>
      createPrompt(carol.user.id, { title, body: `${title} body`, ...extra });
    // Created one after another, so "updated" order is predictable.
    await make("Banana", {
      folderId: carol.folder.id,
      tagIds: [carol.tagA.id],
    });
    await make("Apple", { categoryId: carol.category.id, isFavorite: true });
    await make("Cherry", { tagIds: [carol.tagB.id] });
    const trashed = await make("Durian");
    await deletePrompt(carol.user.id, trashed.id);
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: carol.user.id } });
  });

  const titles = (page: { items: { title: string }[] }) =>
    page.items.map((item) => item.title);

  it("only lists the owner's prompts, without the trash", async () => {
    const page = await list(carol.user.id);
    expect(page.total).toBe(3);
    expect(titles(page)).toEqual(["Cherry", "Apple", "Banana"]); // newest first

    const bobsPage = await list(bob.user.id);
    expect(titles(bobsPage)).not.toContain("Cherry");
  });

  it("sorts by title or creation date", async () => {
    expect(titles(await list(carol.user.id, { sort: "title" }))).toEqual([
      "Apple",
      "Banana",
      "Cherry",
    ]);
    expect(titles(await list(carol.user.id, { sort: "created" }))).toEqual([
      "Cherry",
      "Apple",
      "Banana",
    ]);
  });

  it("pages through results", async () => {
    const first = await list(carol.user.id, { sort: "title", pageSize: 2 });
    expect(titles(first)).toEqual(["Apple", "Banana"]);
    expect(first).toMatchObject({ total: 3, page: 1, hasMore: true });

    const second = await list(carol.user.id, {
      sort: "title",
      pageSize: 2,
      page: 2,
    });
    expect(titles(second)).toEqual(["Cherry"]);
    expect(second.hasMore).toBe(false);
  });

  it("filters by folder (or unfiled), category, tags and favorites", async () => {
    expect(
      titles(await list(carol.user.id, { folderId: carol.folder.id })),
    ).toEqual(["Banana"]);
    expect(
      titles(await list(carol.user.id, { folderId: null, sort: "title" })),
    ).toEqual(["Apple", "Cherry"]);
    expect(
      titles(await list(carol.user.id, { categoryId: carol.category.id })),
    ).toEqual(["Apple"]);
    expect(
      titles(
        await list(carol.user.id, {
          tagIds: [carol.tagA.id, carol.tagB.id],
          sort: "title",
        }),
      ),
    ).toEqual(["Banana", "Cherry"]);
    expect(titles(await list(carol.user.id, { favoritesOnly: true }))).toEqual([
      "Apple",
    ]);
  });
});

describe("listPrompts by use", () => {
  let dave: Fixture;
  const HOUR = 60 * 60 * 1000;

  beforeAll(async () => {
    dave = await createUserWithLibrary("Dave");
    // Created one after another, so the never-used ones are ordered too.
    const ids: Record<string, string> = {};
    for (const title of ["Apple", "Banana", "Cherry", "Date", "Elder"]) {
      ids[title] = (
        await createPrompt(dave.user.id, { title, body: `${title} body` })
      ).id;
    }
    // Uses as they'd be counted, set directly so the times are known.
    const used = (title: string, count: number, hoursAgo: number) =>
      prisma.$executeRaw`
        UPDATE "Prompt"
        SET "usageCount" = ${count},
            "lastUsedAt" = ${new Date(Date.now() - hoursAgo * HOUR)}
        WHERE "id" = ${ids[title]}`;
    await used("Apple", 3, 48);
    await used("Banana", 7, 72);
    await used("Cherry", 3, 1);
    // Date and Elder were never used.
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: dave.user.id } });
  });

  const titles = (page: { items: { title: string }[] }) =>
    page.items.map((item) => item.title);

  it("puts the most used first, the one used last first among equals", async () => {
    expect(titles(await list(dave.user.id, { sort: "most-used" }))).toEqual([
      "Banana",
      "Cherry",
      "Apple",
      "Elder",
      "Date",
    ]);
  });

  it("puts the most recently used first", async () => {
    expect(titles(await list(dave.user.id, { sort: "recently-used" }))).toEqual(
      ["Cherry", "Apple", "Banana", "Elder", "Date"],
    );
  });

  it("puts prompts never used last, most recently updated first", async () => {
    const [first, second] = await Promise.all([
      list(dave.user.id, { sort: "recently-used", pageSize: 3 }),
      list(dave.user.id, { sort: "recently-used", pageSize: 3, page: 2 }),
    ]);
    expect(titles(first)).toEqual(["Cherry", "Apple", "Banana"]);
    expect(titles(second)).toEqual(["Elder", "Date"]);
  });

  it("moves a prompt up when it's copied", async () => {
    const date = (await list(dave.user.id)).items.find(
      (item) => item.title === "Date",
    );
    await recordPromptUse(dave.user.id, date!.id);
    expect(titles(await list(dave.user.id, { sort: "recently-used" }))[0]).toBe(
      "Date",
    );
    // Used once: after the prompts used more, before those never used.
    expect(titles(await list(dave.user.id, { sort: "most-used" }))).toEqual([
      "Banana",
      "Cherry",
      "Apple",
      "Date",
      "Elder",
    ]);
  });
});

describe("the remembered sort", () => {
  it("is nothing until the user chooses one", async () => {
    const erin = await createUserWithLibrary("Erin");
    try {
      expect(await getLibrarySort(erin.user.id)).toBeUndefined();
    } finally {
      await prisma.user.delete({ where: { id: erin.user.id } });
    }
  });

  it("is the sort the user chose last, theirs alone", async () => {
    await setLibrarySort(alice.user.id, "title");
    await setLibrarySort(alice.user.id, "most-used");
    await setLibrarySort(bob.user.id, "created");
    expect(await getLibrarySort(alice.user.id)).toBe("most-used");
    expect(await getLibrarySort(bob.user.id)).toBe("created");
  });

  it("is ignored if it's a sort that no longer exists", async () => {
    await prisma.user.update({
      where: { id: alice.user.id },
      data: { librarySort: "oldest" },
    });
    expect(await getLibrarySort(alice.user.id)).toBeUndefined();
  });
});

describe("listPrompts with filters together", () => {
  let dave: Fixture;

  beforeAll(async () => {
    dave = await createUserWithLibrary("Dave");
    const make = (title: string, extra: object = {}) =>
      createPrompt(dave.user.id, { title, body: `${title} body`, ...extra });
    await make("Both tags", {
      tagIds: [dave.tagA.id, dave.tagB.id],
      categoryId: dave.category.id,
      folderId: dave.folder.id,
      isFavorite: true,
    });
    await make("Only email", {
      tagIds: [dave.tagA.id],
      categoryId: dave.category.id,
    });
    await make("Only summary", { tagIds: [dave.tagB.id] });
    await make("No tags", { folderId: dave.folder.id });
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: dave.user.id } });
  });

  const titles = async (params: object) =>
    (await list(dave.user.id, { sort: "title", ...params })).items.map(
      (item) => item.title,
    );
  const bothTags = () => [dave.tagA.id, dave.tagB.id];

  it("matches any of the tags, or all of them", async () => {
    expect(await titles({ tagIds: bothTags() })).toEqual([
      "Both tags",
      "Only email",
      "Only summary",
    ]);
    expect(await titles({ tagIds: bothTags(), tagMatch: "all" })).toEqual([
      "Both tags",
    ]);
    expect(await titles({ tagIds: [dave.tagB.id], tagMatch: "all" })).toEqual([
      "Both tags",
      "Only summary",
    ]);
  });

  it("finds prompts with no category", async () => {
    expect(await titles({ categoryId: null })).toEqual([
      "No tags",
      "Only summary",
    ]);
  });

  it("narrows by every filter at once", async () => {
    expect(
      await titles({ tagIds: bothTags(), categoryId: dave.category.id }),
    ).toEqual(["Both tags", "Only email"]);
    expect(
      await titles({
        tagIds: bothTags(),
        categoryId: dave.category.id,
        favoritesOnly: true,
      }),
    ).toEqual(["Both tags"]);
    expect(await titles({ folderId: null, tagIds: bothTags() })).toEqual([
      "Only email",
      "Only summary",
    ]);
    expect(
      await titles({
        folderId: dave.folder.id,
        categoryId: null,
        tagIds: bothTags(),
      }),
    ).toEqual([]);
  });
});

describe("getPromptFormOptions", () => {
  it("lists only the owner's folders, categories and tags, with folder paths", async () => {
    const child = await prisma.folder.create({
      data: {
        ownerId: alice.user.id,
        name: "Emails",
        parentId: alice.folder.id,
      },
    });

    const options = await getPromptFormOptions(alice.user.id);

    expect(options.folders).toEqual([
      { id: alice.folder.id, path: "Work" },
      { id: child.id, path: "Work / Emails" },
    ]);
    expect(options.categories).toEqual([
      { id: alice.category.id, name: "Writing", color: "blue" },
    ]);
    expect(options.tags.map((tag) => tag.id)).toEqual([
      alice.tagA.id,
      alice.tagB.id,
    ]);

    const bobsOptions = await getPromptFormOptions(bob.user.id);
    expect(bobsOptions.folders).toEqual([{ id: bob.folder.id, path: "Work" }]);
  });
});

describe("getPromptDetails", () => {
  it("includes the folders above the prompt's folder", async () => {
    const child = await prisma.folder.create({
      data: {
        ownerId: alice.user.id,
        name: "Clients",
        parentId: alice.folder.id,
      },
    });
    const prompt = await createPrompt(alice.user.id, {
      title: "Nested",
      body: "Hello",
      folderId: child.id,
    });

    const details = await getPromptDetails(alice.user.id, prompt.id);

    expect(details?.prompt.id).toBe(prompt.id);
    expect(details?.folderTrail).toEqual([
      { id: alice.folder.id, name: "Work" },
      { id: child.id, name: "Clients" },
    ]);
  });

  it("has an empty trail for an unfiled prompt, and nothing for someone else's", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Unfiled",
      body: "Hello",
    });

    expect(
      (await getPromptDetails(alice.user.id, prompt.id))?.folderTrail,
    ).toEqual([]);
    expect(await getPromptDetails(bob.user.id, prompt.id)).toBeNull();
  });
});

describe("duplicatePrompt", () => {
  it("copies everything but history, favorite and usage", async () => {
    const original = await createPrompt(alice.user.id, {
      title: "Release notes",
      body: "Turn this changelog into release notes.",
      description: "For product updates",
      folderId: alice.folder.id,
      categoryId: alice.category.id,
      tagIds: [alice.tagA.id, alice.tagB.id],
      isFavorite: true,
    });
    await updatePrompt(alice.user.id, original.id, { body: "Version two." });

    const copy = await duplicatePrompt(alice.user.id, original.id);

    expect(copy.id).not.toBe(original.id);
    expect(copy).toMatchObject({
      title: "Release notes (copy)",
      body: "Version two.",
      description: "For product updates",
      folder: { id: alice.folder.id },
      category: { id: alice.category.id },
      isFavorite: false,
      usageCount: 0,
      versionCount: 1,
    });
    expect(copy.tags.map((tag) => tag.id).sort()).toEqual(
      [alice.tagA.id, alice.tagB.id].sort(),
    );
    const [version] = await prisma.promptVersion.findMany({
      where: { promptId: copy.id },
    });
    expect(version).toMatchObject({
      version: 1,
      source: "MANUAL",
      note: 'Duplicated from "Release notes"',
    });
  });

  it("can't copy someone else's prompt", async () => {
    const original = await createPrompt(alice.user.id, {
      title: "Private",
      body: "Hello",
    });
    await expect(duplicatePrompt(bob.user.id, original.id)).rejects.toThrow(
      PromptNotFoundError,
    );
  });
});

describe("recordPromptUse", () => {
  it("counts each copy and when it happened, without changing updatedAt", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Standup notes",
      body: "Summarize what I did yesterday.",
    });
    expect(prompt).toMatchObject({ usageCount: 0, lastUsedAt: null });

    await recordPromptUse(alice.user.id, prompt.id);
    await recordPromptUse(alice.user.id, prompt.id);

    const used = await getPrompt(alice.user.id, prompt.id);
    expect(used?.usageCount).toBe(2);
    // Within a minute of now: a time zone mix-up would be hours off, and a
    // minute leaves room for a slow test run.
    expect(
      Math.abs((used?.lastUsedAt?.getTime() ?? 0) - Date.now()),
    ).toBeLessThan(60_000);
    expect(used?.updatedAt).toEqual(prompt.updatedAt);
  });

  it("won't count someone else's prompt or one in the trash", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Private",
      body: "Hello",
    });
    await expect(recordPromptUse(bob.user.id, prompt.id)).rejects.toThrow(
      PromptNotFoundError,
    );

    await deletePrompt(alice.user.id, prompt.id);
    await expect(recordPromptUse(alice.user.id, prompt.id)).rejects.toThrow(
      PromptNotFoundError,
    );
    const row = await prisma.prompt.findUnique({ where: { id: prompt.id } });
    expect(row?.usageCount).toBe(0);
  });
});

describe("setPromptFavorite", () => {
  it("stars and unstars a prompt, without changing updatedAt", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Weekly plan",
      body: "Plan my week.",
    });
    await setPromptFavorite(alice.user.id, prompt.id, true);
    const starred = await getPrompt(alice.user.id, prompt.id);
    expect(starred?.isFavorite).toBe(true);
    expect(starred?.updatedAt).toEqual(prompt.updatedAt);
    expect(
      (await list(alice.user.id, { favoritesOnly: true })).items.map(
        (item) => item.id,
      ),
    ).toContain(prompt.id);

    // Starring it again changes nothing.
    await setPromptFavorite(alice.user.id, prompt.id, true);
    await setPromptFavorite(alice.user.id, prompt.id, false);
    const unstarred = await getPrompt(alice.user.id, prompt.id);
    expect(unstarred?.isFavorite).toBe(false);
    expect(unstarred?.updatedAt).toEqual(prompt.updatedAt);
  });

  it("won't star someone else's prompt or one in the trash", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Private",
      body: "Hello",
    });
    await expect(
      setPromptFavorite(bob.user.id, prompt.id, true),
    ).rejects.toThrow(PromptNotFoundError);

    await deletePrompt(alice.user.id, prompt.id);
    await expect(
      setPromptFavorite(alice.user.id, prompt.id, true),
    ).rejects.toThrow(PromptNotFoundError);
    const row = await prisma.prompt.findUnique({ where: { id: prompt.id } });
    expect(row?.isFavorite).toBe(false);
  });
});

describe("getPromptHistory", () => {
  async function promptWithThreeVersions() {
    const prompt = await createPrompt(alice.user.id, {
      title: "Summary",
      body: "One",
      note: "First",
    });
    await updatePrompt(alice.user.id, prompt.id, { body: "Two" });
    await updatePrompt(alice.user.id, prompt.id, {
      title: "Short summary",
      body: "Three",
      note: "Shorter",
    });
    return prompt;
  }

  it("lists versions newest first and opens the current one by default", async () => {
    const prompt = await promptWithThreeVersions();

    const history = await getPromptHistory(alice.user.id, prompt.id);

    expect(history?.prompt).toEqual({
      id: prompt.id,
      title: "Short summary",
      workspaceId: null,
    });
    expect(
      history?.versions.map(({ version, source, note }) => ({
        version,
        source,
        note,
      })),
    ).toEqual([
      { version: 3, source: "MANUAL", note: "Shorter" },
      { version: 2, source: "MANUAL", note: null },
      { version: 1, source: "MANUAL", note: "First" },
    ]);
    expect(history?.selected).toMatchObject({ version: 3, body: "Three" });
    expect(history?.compared).toBeNull();
    expect(history?.sameAsCurrent).toBe(true);
  });

  it("opens and compares the versions asked for", async () => {
    const prompt = await promptWithThreeVersions();

    const history = await getPromptHistory(alice.user.id, prompt.id, {
      version: 1,
      compare: 3,
    });

    expect(history?.selected).toMatchObject({
      version: 1,
      title: "Summary",
      body: "One",
    });
    expect(history?.compared).toMatchObject({ version: 3, body: "Three" });
    expect(history?.sameAsCurrent).toBe(false);
  });

  it("falls back for versions that don't exist", async () => {
    const prompt = await promptWithThreeVersions();

    const history = await getPromptHistory(alice.user.id, prompt.id, {
      version: 99,
      compare: 3,
    });

    // 99 falls back to the current version, which can't be compared with itself.
    expect(history?.selected.version).toBe(3);
    expect(history?.compared).toBeNull();
  });

  it("is null for someone else's prompt or one in the trash", async () => {
    const prompt = await promptWithThreeVersions();
    expect(await getPromptHistory(bob.user.id, prompt.id)).toBeNull();

    await deletePrompt(alice.user.id, prompt.id);
    expect(await getPromptHistory(alice.user.id, prompt.id)).toBeNull();
  });
});

describe("restoreVersion", () => {
  it("saves the old version as a new one and keeps every version", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Plan",
      body: "Version one",
    });
    await updatePrompt(alice.user.id, prompt.id, {
      title: "Plan v2",
      body: "Version two",
    });

    expect(await restoreVersion(alice.user.id, prompt.id, 1)).toEqual({
      version: 3,
      restored: true,
    });

    expect(await getPrompt(alice.user.id, prompt.id)).toMatchObject({
      title: "Plan",
      body: "Version one",
      versionCount: 3,
    });
    const versions = await prisma.promptVersion.findMany({
      where: { promptId: prompt.id },
      orderBy: { version: "asc" },
    });
    expect(
      versions.map(({ version, title, body, source, note }) => ({
        version,
        title,
        body,
        source,
        note,
      })),
    ).toEqual([
      {
        version: 1,
        title: "Plan",
        body: "Version one",
        source: "MANUAL",
        note: null,
      },
      {
        version: 2,
        title: "Plan v2",
        body: "Version two",
        source: "MANUAL",
        note: null,
      },
      {
        version: 3,
        title: "Plan",
        body: "Version one",
        source: "RESTORED",
        note: "Restored from version 1",
      },
    ]);
  });

  it("saves nothing when the prompt already matches that version", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Same",
      body: "Unchanged",
    });

    expect(await restoreVersion(alice.user.id, prompt.id, 1)).toEqual({
      version: 1,
      restored: false,
    });
    expect((await getPrompt(alice.user.id, prompt.id))?.versionCount).toBe(1);
  });

  it("won't restore someone else's prompt or a version that doesn't exist", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Mine",
      body: "Hello",
    });
    await updatePrompt(alice.user.id, prompt.id, { body: "Hello again" });

    await expect(restoreVersion(bob.user.id, prompt.id, 1)).rejects.toThrow(
      PromptNotFoundError,
    );
    await expect(restoreVersion(alice.user.id, prompt.id, 7)).rejects.toThrow(
      PromptNotFoundError,
    );
    expect((await getPrompt(alice.user.id, prompt.id))?.versionCount).toBe(2);
  });
});

describe("trash", () => {
  const DAY = 24 * 60 * 60 * 1000;

  // Puts a prompt in the trash as if it had been deleted `days` ago.
  async function trashedDaysAgo(days: number, title = "Old") {
    const prompt = await createPrompt(alice.user.id, { title, body: "b" });
    await prisma.prompt.update({
      where: { id: prompt.id },
      data: { deletedAt: new Date(Date.now() - days * DAY) },
    });
    return prompt;
  }

  it("deleting and restoring a prompt leaves updatedAt alone", async () => {
    const prompt = await createPrompt(alice.user.id, {
      title: "Undo me",
      body: "b",
    });

    await deletePrompt(alice.user.id, prompt.id);
    expect(await getPrompt(alice.user.id, prompt.id)).toBeNull();
    await restorePrompt(alice.user.id, prompt.id);

    const restored = await getPrompt(alice.user.id, prompt.id);
    expect(restored?.updatedAt).toEqual(prompt.updatedAt);
    expect((await list(alice.user.id)).items.map((item) => item.id)).toContain(
      prompt.id,
    );
  });

  it("lists the owner's trash, most recently deleted first, within 30 days", async () => {
    const older = await trashedDaysAgo(3, "Three days");
    const newer = await trashedDaysAgo(1, "One day");
    const expired = await trashedDaysAgo(TRASH_DAYS + 1, "Expired");

    const trash = await listTrash(alice.user.id);
    const ids = trash.map((item) => item.id);

    expect(ids.indexOf(newer.id)).toBeLessThan(ids.indexOf(older.id));
    expect(ids).not.toContain(expired.id);
    expect(trash.find((item) => item.id === newer.id)).toMatchObject({
      title: "One day",
      versionCount: 1,
    });
    expect((await listTrash(bob.user.id)).map((item) => item.id)).not.toContain(
      newer.id,
    );
  });

  it("can't restore someone else's prompt, one not in the trash, or one past 30 days", async () => {
    const live = await createPrompt(alice.user.id, {
      title: "Live",
      body: "b",
    });
    const trashed = await trashedDaysAgo(2);
    const expired = await trashedDaysAgo(TRASH_DAYS + 1);

    for (const [ownerId, id] of [
      [bob.user.id, trashed.id],
      [alice.user.id, live.id],
      [alice.user.id, expired.id],
    ] as const) {
      await expect(restorePrompt(ownerId, id)).rejects.toThrow(
        PromptNotFoundError,
      );
    }
  });

  it("deletes a prompt in the trash forever, with its versions", async () => {
    const trashed = await trashedDaysAgo(1);

    await deletePromptForever(alice.user.id, trashed.id);

    expect(
      await prisma.prompt.findUnique({ where: { id: trashed.id } }),
    ).toBeNull();
    expect(
      await prisma.promptVersion.count({ where: { promptId: trashed.id } }),
    ).toBe(0);
  });

  it("only deletes forever what's in the owner's trash", async () => {
    const live = await createPrompt(alice.user.id, {
      title: "Live",
      body: "b",
    });
    const trashed = await trashedDaysAgo(1);

    await expect(deletePromptForever(alice.user.id, live.id)).rejects.toThrow(
      PromptNotFoundError,
    );
    await expect(deletePromptForever(bob.user.id, trashed.id)).rejects.toThrow(
      PromptNotFoundError,
    );
    expect(
      await prisma.prompt.count({
        where: { id: { in: [live.id, trashed.id] } },
      }),
    ).toBe(2);
  });

  it("purges prompts that have been in the trash over 30 days", async () => {
    const recent = await trashedDaysAgo(TRASH_DAYS - 1);
    const expired = await trashedDaysAgo(TRASH_DAYS + 1);
    const live = await createPrompt(alice.user.id, {
      title: "Live",
      body: "b",
    });

    expect(await purgeExpiredTrash()).toBeGreaterThanOrEqual(1);

    const left = await prisma.prompt.findMany({
      where: { id: { in: [recent.id, expired.id, live.id] } },
      select: { id: true },
    });
    expect(left.map((row) => row.id).sort()).toEqual(
      [recent.id, live.id].sort(),
    );
  });
});

describe("copyTitle", () => {
  it("adds (copy), shortening long titles to fit", () => {
    expect(copyTitle("Plan my week")).toBe("Plan my week (copy)");
    const long = copyTitle("x".repeat(PROMPT_LIMITS.title));
    expect(long).toHaveLength(PROMPT_LIMITS.title);
    expect(long.endsWith("x (copy)")).toBe(true);
  });
});

describe("bulk changes", () => {
  let dana: Fixture;

  beforeAll(async () => {
    dana = await createUserWithLibrary("Dana");
  });

  afterAll(async () => {
    await prisma.user.delete({ where: { id: dana.user.id } });
  });

  const make = (title: string, extra: object = {}) =>
    createPrompt(dana.user.id, { title, body: `${title} body`, ...extra });
  const row = (id: string) =>
    prisma.prompt.findUniqueOrThrow({
      where: { id },
      include: { tags: { select: { tagId: true } } },
    });

  it("moves prompts into a folder and back out, without counting as an edit", async () => {
    const [a, b] = await Promise.all([make("Move A"), make("Move B")]);
    const trashed = await make("Move trashed");
    await deletePrompt(dana.user.id, trashed.id);

    const ids = [a.id, b.id, trashed.id, alice.folder.id];
    expect(await movePrompts(dana.user.id, ids, dana.folder.id)).toBe(2);
    const moved = await row(a.id);
    expect(moved.folderId).toBe(dana.folder.id);
    expect(moved.updatedAt).toEqual(a.updatedAt);
    // Prompts in the trash stay where they were.
    expect((await row(trashed.id)).folderId).toBeNull();

    expect(await movePrompts(dana.user.id, [a.id], null)).toBe(1);
    expect((await row(a.id)).folderId).toBeNull();
  });

  it("only moves the owner's prompts, into the owner's folders", async () => {
    const mine = await make("Mine to move");
    const theirs = await createPrompt(bob.user.id, {
      title: "Bob's",
      body: "Text",
    });

    expect(await movePrompts(dana.user.id, [theirs.id], dana.folder.id)).toBe(
      0,
    );
    expect((await row(theirs.id)).folderId).toBeNull();
    await expect(
      movePrompts(dana.user.id, [mine.id], bob.folder.id),
    ).rejects.toThrow(InvalidReferenceError);
  });

  it("sets and clears the category of prompts", async () => {
    const [a, b] = await Promise.all([make("Cat A"), make("Cat B")]);
    expect(
      await setPromptsCategory(dana.user.id, [a.id, b.id], dana.category.id),
    ).toBe(2);
    expect((await row(b.id)).categoryId).toBe(dana.category.id);
    expect((await row(b.id)).updatedAt).toEqual(b.updatedAt);

    expect(await setPromptsCategory(dana.user.id, [b.id], null)).toBe(1);
    expect((await row(b.id)).categoryId).toBeNull();
    await expect(
      setPromptsCategory(dana.user.id, [a.id], bob.category.id),
    ).rejects.toThrow(InvalidReferenceError);
  });

  it("adds a tag where it's missing, up to the tag limit", async () => {
    const fresh = await make("Tag fresh");
    const tagged = await make("Tag already", { tagIds: [dana.tagA.id] });
    // A prompt with as many tags as allowed, none of them tagA.
    const fillers = await Promise.all(
      Array.from({ length: PROMPT_LIMITS.tags }, (_, index) =>
        prisma.tag.create({
          data: { ownerId: dana.user.id, name: `filler-${index}` },
        }),
      ),
    );
    const full = await make("Tag full", {
      tagIds: fillers.map((tag) => tag.id),
    });

    expect(
      await addTagToPrompts(
        dana.user.id,
        [fresh.id, tagged.id, full.id],
        dana.tagA.id,
      ),
    ).toEqual({ added: 1, alreadyTagged: 1, full: 1 });
    expect((await row(fresh.id)).tags).toEqual([{ tagId: dana.tagA.id }]);
    expect((await row(full.id)).tags).toHaveLength(PROMPT_LIMITS.tags);
    await expect(
      addTagToPrompts(dana.user.id, [fresh.id], bob.tagA.id),
    ).rejects.toThrow(InvalidReferenceError);
  });

  it("moves prompts to the trash and back", async () => {
    const [a, b] = await Promise.all([make("Trash A"), make("Trash B")]);
    expect(await deletePrompts(dana.user.id, [a.id, b.id])).toBe(2);
    expect(await getPrompt(dana.user.id, a.id)).toBeNull();
    // Already in the trash: nothing more to do.
    expect(await deletePrompts(dana.user.id, [a.id])).toBe(0);

    expect(await restorePrompts(dana.user.id, [a.id, b.id])).toBe(2);
    expect(await getPrompt(dana.user.id, b.id)).not.toBeNull();
    expect((await row(a.id)).updatedAt).toEqual(a.updatedAt);
  });

  it("can't trash or restore another user's prompts", async () => {
    const theirs = await createPrompt(bob.user.id, {
      title: "Bob's other",
      body: "Text",
    });
    expect(await deletePrompts(dana.user.id, [theirs.id])).toBe(0);
    await deletePrompt(bob.user.id, theirs.id);
    expect(await restorePrompts(dana.user.id, [theirs.id])).toBe(0);
  });
});
