import { randomUUID } from "node:crypto";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { prisma } from "@/lib/db";
import { listPromptsSchema } from "@/lib/prompts/schemas";
import { listPrompts, restorePrompt } from "@/lib/prompts/service";

import { FOLDER_LIMITS } from "./schemas";
import {
  countUnfiledPrompts,
  createFolder,
  deleteFolder,
  FolderNotFoundError,
  FolderRuleError,
  getFolder,
  getFolderDetails,
  getFolderTree,
  moveFolder,
  renameFolder,
} from "./service";

// Runs against the test database (see vitest.config.mts). Every test gets a new
// user, so each one starts with no folders.

// The app's client, with every SQL statement recorded, to count the queries
// the folder tree takes.
const sql = vi.hoisted(() => ({ statements: [] as string[] }));
vi.mock("@/lib/db", async () => {
  const { PrismaPg } = await import("@prisma/adapter-pg");
  const { PrismaClient } = await import("@/generated/prisma/client");
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
    log: [{ emit: "event", level: "query" }],
  });
  client.$on("query", (event) => sql.statements.push(event.query));
  return { prisma: client };
});

const userIds: string[] = [];
let owner: string;

async function createUser() {
  const user = await prisma.user.create({
    data: {
      name: "Folder tester",
      email: `folders-${randomUUID()}@example.test`,
    },
  });
  userIds.push(user.id);
  return user.id;
}

beforeEach(async () => {
  owner = await createUser();
});

afterAll(async () => {
  // Deleting the users removes everything they own.
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

const folder = (name: string, parentId: string | null = null) =>
  createFolder(owner, { name, parentId });

/** A prompt in a folder, optionally already in the trash. */
async function addPrompt(
  folderId: string | null,
  { trashed = false }: { trashed?: boolean } = {},
) {
  return prisma.prompt.create({
    data: {
      ownerId: owner,
      title: "A prompt",
      body: "Text",
      folderId,
      deletedAt: trashed ? new Date("2026-11-20T00:00:00Z") : null,
      versions: { create: { version: 1, title: "A prompt", body: "Text" } },
    },
  });
}

/** Folder names under a parent, in order. */
async function namesIn(parentId: string | null) {
  const rows = await prisma.folder.findMany({
    where: { ownerId: owner, parentId },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { name: true },
  });
  return rows.map((row) => row.name);
}

/** Expects a FolderRuleError for `field` with `message`. */
async function expectRule(
  promise: Promise<unknown>,
  field: FolderRuleError["field"],
  message: string,
) {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(FolderRuleError);
  expect(error).toMatchObject({ field, message });
}

/** A chain of folders nested `levels` deep: L1 > L2 > …. Returns them in order. */
async function chain(levels: number, prefix = "L") {
  const folders = [];
  let parentId: string | null = null;
  for (let level = 1; level <= levels; level++) {
    const created = await folder(`${prefix}${level}`, parentId);
    folders.push(created);
    parentId = created.id;
  }
  return folders;
}

describe("createFolder", () => {
  it("adds top-level folders at the end, in order", async () => {
    const work = await folder("Work");
    const personal = await folder("Personal");
    expect(work).toMatchObject({ name: "Work", parentId: null, sortOrder: 0 });
    expect(personal).toMatchObject({ parentId: null, sortOrder: 1 });
    expect(await namesIn(null)).toEqual(["Work", "Personal"]);
  });

  it("nests a folder inside another, any number of levels", async () => {
    const work = await folder("Work");
    const meetings = await folder("Meetings", work.id);
    const weekly = await folder("Weekly", meetings.id);
    expect(meetings.parentId).toBe(work.id);
    expect(weekly.parentId).toBe(meetings.id);

    const [top] = await getFolderTree(owner);
    expect(top?.name).toBe("Work");
    expect(top?.children[0]?.name).toBe("Meetings");
    expect(top?.children[0]?.children[0]?.name).toBe("Weekly");
  });

  it("rejects a parent that doesn't exist or isn't the owner's", async () => {
    const someoneElse = await createUser();
    const theirs = await createFolder(someoneElse, { name: "Theirs" });
    for (const parentId of [theirs.id, "missing"]) {
      await expectRule(
        folder("Inside", parentId),
        "parentId",
        "That folder doesn't exist.",
      );
    }
    expect(await namesIn(theirs.id)).toEqual([]);
  });

  it(`nests at most ${FOLDER_LIMITS.depth} levels deep`, async () => {
    const levels = await chain(FOLDER_LIMITS.depth);
    await expectRule(
      folder("Too deep", levels.at(-1)!.id),
      "parentId",
      `Folders can only nest ${FOLDER_LIMITS.depth} levels deep.`,
    );
  });
});

describe("unique names", () => {
  it("rejects a name that's taken in the same folder, ignoring case", async () => {
    const work = await folder("Work");
    await folder("Emails", work.id);

    await expectRule(
      folder("work"),
      "name",
      "There’s already a folder called “work” at the top level.",
    );
    await expectRule(
      folder("EMAILS", work.id),
      "name",
      "“Work” already has a folder called “EMAILS”.",
    );
  });

  it("allows the same name in different folders and for other users", async () => {
    const work = await folder("Work");
    const personal = await folder("Personal");
    await folder("Emails", work.id);
    await expect(folder("Emails", personal.id)).resolves.toMatchObject({
      name: "Emails",
    });
    await expect(folder("Emails")).resolves.toMatchObject({ name: "Emails" });

    const someoneElse = await createUser();
    await expect(
      createFolder(someoneElse, { name: "Work" }),
    ).resolves.toMatchObject({ name: "Work" });
  });

  it("rejects renaming to a taken name, but allows changing the case", async () => {
    const work = await folder("Work");
    await folder("Personal");

    await expectRule(
      renameFolder(owner, work.id, "PERSONAL"),
      "name",
      "There’s already a folder called “PERSONAL” at the top level.",
    );
    await expect(renameFolder(owner, work.id, "WORK")).resolves.toMatchObject({
      id: work.id,
      name: "WORK",
    });
    await expect(
      renameFolder(owner, work.id, "Projects"),
    ).resolves.toMatchObject({ name: "Projects" });
    expect(await namesIn(null)).toEqual(["Projects", "Personal"]);
  });

  it("can't rename another user's folder", async () => {
    const someoneElse = await createUser();
    const theirs = await createFolder(someoneElse, { name: "Theirs" });
    await expect(renameFolder(owner, theirs.id, "Mine")).rejects.toThrow(
      FolderNotFoundError,
    );
  });
});

describe("moveFolder", () => {
  it("moves a folder with its subfolders and prompts into another folder", async () => {
    const work = await folder("Work");
    const archive = await folder("Archive");
    const meetings = await folder("Meetings", work.id);
    const weekly = await folder("Weekly", meetings.id);
    const prompt = await addPrompt(meetings.id);

    const moved = await moveFolder(owner, meetings.id, {
      parentId: archive.id,
    });
    expect(moved).toMatchObject({ parentId: archive.id, sortOrder: 0 });
    expect(await namesIn(work.id)).toEqual([]);
    expect(await namesIn(archive.id)).toEqual(["Meetings"]);
    // What's inside comes along.
    const after = await prisma.folder.findUnique({ where: { id: weekly.id } });
    expect(after?.parentId).toBe(meetings.id);
    const promptAfter = await prisma.prompt.findUnique({
      where: { id: prompt.id },
    });
    expect(promptAfter?.folderId).toBe(meetings.id);
  });

  it("moves a folder to the top level, after the other folders", async () => {
    const work = await folder("Work");
    const emails = await folder("Emails", work.id);
    await folder("Personal");

    await moveFolder(owner, emails.id, { parentId: null });
    expect(await namesIn(null)).toEqual(["Work", "Personal", "Emails"]);
  });

  it("blocks moving a folder into itself or one of its subfolders", async () => {
    const levels = await chain(3);
    const [top, child, grandchild] = levels.map((level) => level.id) as [
      string,
      string,
      string,
    ];
    for (const parentId of [top, child, grandchild]) {
      await expectRule(
        moveFolder(owner, top, { parentId }),
        "parentId",
        "A folder can’t go inside itself or one of its own subfolders.",
      );
    }
    // Nothing moved.
    const rows = await prisma.folder.findMany({
      where: { ownerId: owner },
      select: { id: true, parentId: true },
    });
    expect(new Map(rows.map((row) => [row.id, row.parentId]))).toEqual(
      new Map([
        [top, null],
        [child, top],
        [grandchild, child],
      ]),
    );
  });

  it("lets only one of two opposite moves through at once", async () => {
    // Pairs of folders, each about to be moved into the other at the same time.
    const pairs = [];
    for (let pair = 1; pair <= 5; pair++) {
      pairs.push([await folder(`A${pair}`), await folder(`B${pair}`)] as const);
    }
    // Open enough database connections first, so the moves really overlap
    // instead of waiting for a connection one by one.
    await Promise.all(
      Array.from(
        { length: 10 },
        () => prisma.$executeRaw`SELECT pg_sleep(0.05)`,
      ),
    );

    const results = await Promise.all(
      pairs.map(([a, b]) =>
        Promise.allSettled([
          moveFolder(owner, a.id, { parentId: b.id }),
          moveFolder(owner, b.id, { parentId: a.id }),
        ]),
      ),
    );
    for (const [first, second] of results) {
      const rejected = first?.status === "rejected" ? first : second;
      expect([first?.status, second?.status].sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      expect(rejected?.status === "rejected" && rejected.reason).toBeInstanceOf(
        FolderRuleError,
      );
    }
    // One folder of each pair is still at the top level, so there's no loop.
    const topLevel = await prisma.folder.count({
      where: { ownerId: owner, parentId: null },
    });
    expect(topLevel).toBe(pairs.length);
  });

  it("rejects a move where the name is taken", async () => {
    const work = await folder("Work");
    const personal = await folder("Personal");
    const workEmails = await folder("Emails", work.id);
    await folder("emails", personal.id);

    await expectRule(
      moveFolder(owner, workEmails.id, { parentId: personal.id }),
      "parentId",
      "“Personal” already has a folder called “Emails”.",
    );
  });

  it("counts the folder's own subfolders toward the depth limit", async () => {
    const deep = await chain(FOLDER_LIMITS.depth - 1, "D");
    const branch = await chain(2, "B");
    // Two more levels on top of nine is too deep, one more is fine.
    await expectRule(
      moveFolder(owner, branch[0]!.id, { parentId: deep.at(-1)!.id }),
      "parentId",
      `Folders can only nest ${FOLDER_LIMITS.depth} levels deep.`,
    );
    await expect(
      moveFolder(owner, branch[1]!.id, { parentId: deep.at(-1)!.id }),
    ).resolves.toMatchObject({ parentId: deep.at(-1)!.id });
  });

  it("reorders folders within the same parent", async () => {
    const a = await folder("A");
    await folder("B");
    const c = await folder("C");

    await moveFolder(owner, c.id, { parentId: null, position: 0 });
    expect(await namesIn(null)).toEqual(["C", "A", "B"]);
    await moveFolder(owner, c.id, { parentId: null, position: 1 });
    expect(await namesIn(null)).toEqual(["A", "C", "B"]);
    // A position past the end puts it last.
    await moveFolder(owner, a.id, { parentId: null, position: 99 });
    expect(await namesIn(null)).toEqual(["C", "B", "A"]);
    // The same parent without a position leaves it where it is.
    await moveFolder(owner, c.id, { parentId: null });
    expect(await namesIn(null)).toEqual(["C", "B", "A"]);
  });

  it("puts a moved folder at a position in its new parent", async () => {
    const work = await folder("Work");
    await folder("Drafts", work.id);
    await folder("Emails", work.id);
    const personal = await folder("Personal");

    await moveFolder(owner, personal.id, { parentId: work.id, position: 1 });
    expect(await namesIn(work.id)).toEqual(["Drafts", "Personal", "Emails"]);
  });

  it("can't move another user's folder, or into one", async () => {
    const mine = await folder("Mine");
    const someoneElse = await createUser();
    const theirs = await createFolder(someoneElse, { name: "Theirs" });
    await expect(
      moveFolder(owner, theirs.id, { parentId: null }),
    ).rejects.toThrow(FolderNotFoundError);
    await expectRule(
      moveFolder(owner, mine.id, { parentId: theirs.id }),
      "parentId",
      "That folder doesn't exist.",
    );
  });
});

describe("deleteFolder, moving the contents to the parent", () => {
  it("puts the subfolders and prompts in the parent, where the folder was", async () => {
    const work = await folder("Work");
    await folder("Admin", work.id);
    const meetings = await folder("Meetings", work.id);
    await folder("Travel", work.id);
    const weekly = await folder("Weekly", meetings.id);
    const yearly = await folder("Yearly", meetings.id);
    const deep = await folder("Deep", weekly.id);
    const prompt = await addPrompt(meetings.id);
    const trashed = await addPrompt(meetings.id, { trashed: true });

    const result = await deleteFolder(owner, meetings.id, "move");
    expect(result).toEqual({ contents: "move", subfolders: 2, prompts: 1 });

    expect(await prisma.folder.count({ where: { id: meetings.id } })).toBe(0);
    expect(await namesIn(work.id)).toEqual([
      "Admin",
      "Weekly",
      "Yearly",
      "Travel",
    ]);
    // Subfolders keep their own contents.
    const deepAfter = await prisma.folder.findUnique({
      where: { id: deep.id },
    });
    expect(deepAfter?.parentId).toBe(weekly.id);
    expect(
      (await prisma.folder.findUnique({ where: { id: yearly.id } }))?.parentId,
    ).toBe(work.id);

    // Prompts move to the parent without counting as edited, and prompts in
    // the trash move too, so restoring one puts it in the parent.
    const [promptAfter, trashedAfter] = await Promise.all(
      [prompt.id, trashed.id].map((id) =>
        prisma.prompt.findUniqueOrThrow({ where: { id } }),
      ),
    );
    expect(promptAfter?.folderId).toBe(work.id);
    expect(promptAfter?.updatedAt).toEqual(prompt.updatedAt);
    expect(promptAfter?.deletedAt).toBeNull();
    expect(trashedAfter?.folderId).toBe(work.id);
    expect(trashedAfter?.deletedAt).toEqual(trashed.deletedAt);
  });

  it("adds a number to a subfolder whose name is taken in the parent", async () => {
    const work = await folder("Work");
    await folder("Emails", work.id);
    const inbox = await folder("Inbox", work.id);
    await folder("emails", inbox.id);
    // A subfolder can have the deleted folder's own name.
    await folder("Inbox", inbox.id);

    await deleteFolder(owner, inbox.id, "move");
    expect(await namesIn(work.id)).toEqual(["Emails", "emails (2)", "Inbox"]);
  });

  it("puts the contents of a top-level folder at the top level", async () => {
    const work = await folder("Work");
    await folder("Emails", work.id);
    await folder("Personal");
    const prompt = await addPrompt(work.id);

    await expect(deleteFolder(owner, work.id, "move")).resolves.toEqual({
      contents: "move",
      subfolders: 1,
      prompts: 1,
    });
    expect(await namesIn(null)).toEqual(["Emails", "Personal"]);
    const promptAfter = await prisma.prompt.findUnique({
      where: { id: prompt.id },
    });
    expect(promptAfter?.folderId).toBeNull();
  });
});

describe("deleteFolder, moving the contents to the trash", () => {
  it("trashes every prompt inside and deletes the subfolders", async () => {
    const work = await folder("Work");
    const meetings = await folder("Meetings", work.id);
    const weekly = await folder("Weekly", meetings.id);
    const personal = await folder("Personal");
    const inWork = await addPrompt(work.id);
    const inWeekly = await addPrompt(weekly.id);
    const alreadyTrashed = await addPrompt(meetings.id, { trashed: true });
    const elsewhere = await addPrompt(personal.id);
    const unfiled = await addPrompt(null);

    const result = await deleteFolder(owner, work.id, "trash");
    expect(result).toEqual({ contents: "trash", subfolders: 2, prompts: 2 });

    expect(await namesIn(null)).toEqual(["Personal"]);
    expect(
      await prisma.folder.count({
        where: { id: { in: [work.id, meetings.id, weekly.id] } },
      }),
    ).toBe(0);

    const after = new Map(
      (
        await prisma.prompt.findMany({
          where: { ownerId: owner },
          select: {
            id: true,
            folderId: true,
            deletedAt: true,
            updatedAt: true,
          },
        })
      ).map((row) => [row.id, row]),
    );
    for (const prompt of [inWork, inWeekly]) {
      const row = after.get(prompt.id);
      expect(row?.deletedAt).toBeInstanceOf(Date);
      // Out of a folder that's gone, and not counted as edited.
      expect(row?.folderId).toBeNull();
      expect(row?.updatedAt).toEqual(prompt.updatedAt);
    }
    // A prompt that was already in the trash keeps its date.
    expect(after.get(alreadyTrashed.id)?.deletedAt).toEqual(
      alreadyTrashed.deletedAt,
    );
    // Prompts outside the folder aren't touched.
    expect(after.get(elsewhere.id)).toMatchObject({
      folderId: personal.id,
      deletedAt: null,
    });
    expect(after.get(unfiled.id)?.deletedAt).toBeNull();

    // A trashed prompt can be restored, outside any folder.
    await restorePrompt(owner, inWeekly.id);
    const restored = await prisma.prompt.findUnique({
      where: { id: inWeekly.id },
    });
    expect(restored).toMatchObject({ deletedAt: null, folderId: null });
  });

  it("can't delete another user's folder", async () => {
    const someoneElse = await createUser();
    const theirs = await createFolder(someoneElse, { name: "Theirs" });
    for (const contents of ["move", "trash"] as const) {
      await expect(deleteFolder(owner, theirs.id, contents)).rejects.toThrow(
        FolderNotFoundError,
      );
    }
    expect(await prisma.folder.count({ where: { id: theirs.id } })).toBe(1);
  });
});

describe("getFolder", () => {
  it("returns the owner's folder, or null for anyone else's", async () => {
    const work = await folder("Work");
    expect(await getFolder(owner, work.id)).toEqual(work);
    expect(await getFolder(owner, "missing")).toBeNull();

    const someoneElse = await createUser();
    expect(await getFolder(someoneElse, work.id)).toBeNull();
  });
});

describe("getFolderTree", () => {
  it("returns the nested tree with prompt counts, in one query", async () => {
    const work = await folder("Work");
    const emails = await folder("Emails", work.id);
    await folder("Drafts", work.id);
    await folder("Personal");
    await addPrompt(work.id);
    await addPrompt(emails.id);
    await addPrompt(emails.id);
    await addPrompt(emails.id, { trashed: true });
    // Another user's folders aren't included.
    const someoneElse = await createUser();
    await createFolder(someoneElse, { name: "Theirs" });

    sql.statements.length = 0;
    const tree = await getFolderTree(owner);
    expect(sql.statements).toHaveLength(1);

    expect(tree).toEqual([
      {
        id: work.id,
        name: "Work",
        parentId: null,
        promptCount: 1,
        children: [
          {
            id: emails.id,
            name: "Emails",
            parentId: work.id,
            promptCount: 2,
            children: [],
          },
          expect.objectContaining({ name: "Drafts", promptCount: 0 }),
        ],
      },
      expect.objectContaining({ name: "Personal", children: [] }),
    ]);
  });

  it("is empty for a user with no folders", async () => {
    expect(await getFolderTree(owner)).toEqual([]);
  });
});

describe("getFolderDetails", () => {
  it("returns the folder with its trail, subfolders and all folders inside", async () => {
    const work = await folder("Work");
    const emails = await folder("Emails", work.id);
    const drafts = await folder("Drafts", emails.id);
    const sent = await folder("Sent", emails.id);
    await addPrompt(emails.id);
    await addPrompt(drafts.id);

    const details = await getFolderDetails(owner, emails.id);
    expect(details?.trail).toEqual([
      { id: work.id, name: "Work" },
      { id: emails.id, name: "Emails" },
    ]);
    expect(details?.folder).toMatchObject({
      id: emails.id,
      name: "Emails",
      promptCount: 1,
    });
    expect(details?.folder.children.map((child) => child.name)).toEqual([
      "Drafts",
      "Sent",
    ]);
    expect(details?.folder.children[0]?.promptCount).toBe(1);
    expect(details?.ids).toEqual([emails.id, drafts.id, sent.id]);
  });

  it("is null for a folder that doesn't exist or isn't the owner's", async () => {
    const work = await folder("Work");
    expect(await getFolderDetails(owner, "missing")).toBeNull();
    const someoneElse = await createUser();
    expect(await getFolderDetails(someoneElse, work.id)).toBeNull();
  });
});

describe("countUnfiledPrompts", () => {
  it("counts the prompts in no folder, leaving out the trash", async () => {
    const work = await folder("Work");
    await addPrompt(null);
    await addPrompt(null);
    await addPrompt(null, { trashed: true });
    await addPrompt(work.id);
    expect(await countUnfiledPrompts(owner)).toBe(2);
  });
});

describe("listing a folder with its subfolders", () => {
  it("lists the prompts in any of the given folders", async () => {
    const work = await folder("Work");
    const emails = await folder("Emails", work.id);
    const personal = await folder("Personal");
    const inWork = await addPrompt(work.id);
    const inEmails = await addPrompt(emails.id);
    await addPrompt(personal.id);
    await addPrompt(null);

    const page = await listPrompts(
      owner,
      listPromptsSchema.parse({ folderIds: [work.id, emails.id] }),
    );
    expect(page.items.map((item) => item.id).sort()).toEqual(
      [inWork.id, inEmails.id].sort(),
    );
    expect(page.total).toBe(2);
  });
});
