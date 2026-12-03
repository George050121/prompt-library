import "server-only";

import { Prisma, type PromptVersionSource } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  type FolderCrumb,
  folderOptions,
  folderTrail,
} from "@/lib/folder-tree";
import { relocatedPromptSelect, relocatePrompts } from "@/lib/library/relocate";
import {
  type Library,
  libraryFor,
  libraryOf,
  librarySelect,
  librarySql,
  lockLibraries,
  sameLibrary,
  visibleTo,
  visibleToSql,
} from "@/lib/library/scope";
import type { WorkspaceRef } from "@/lib/library/types";
import { searchWords } from "@/lib/search";
import { tagIdsForNames } from "@/lib/tags/service";

import type { PromptFormOptions } from "./form-values";
import {
  type CreatePromptInput,
  isPromptSort,
  type ListPromptsParams,
  PROMPT_LIMITS,
  type PromptSort,
  type UpdatePromptInput,
} from "./schemas";
import { TRASH_DAYS, trashCutoff } from "./trash";

// Data access for prompts. Every function takes the signed-in user's ID and
// only ever touches prompts they can see: their own library's and their
// workspaces' (see src/lib/library/scope.ts). Any other prompt is simply
// "not found". Callers get the ID from requireUser(); see queries.ts and
// actions.ts. A prompt's folder, category and tags are always in the
// prompt's library; moving prompts to another library is in
// src/lib/library/move.ts.

export class PromptNotFoundError extends Error {
  constructor() {
    super("Prompt not found.");
    this.name = "PromptNotFoundError";
  }
}

// A folder, category or tag ID that doesn't exist, that the user can't see,
// or that's in another library than the prompt.
export class InvalidReferenceError extends Error {
  constructor(
    readonly field: "folderId" | "categoryId" | "tagIds",
    message: string,
  ) {
    super(message);
    this.name = "InvalidReferenceError";
  }
}

/** What a prompt comes with, for the user looking at it. */
function promptInclude(userId: string) {
  return {
    folder: { select: { id: true, name: true } },
    category: { select: { id: true, name: true, color: true } },
    tags: {
      select: { tag: { select: { id: true, name: true } } },
      orderBy: { tag: { name: "asc" } },
    },
    workspace: { select: { id: true, name: true } },
    _count: { select: { versions: true } },
    // Their own star, if they starred it.
    favorites: { where: { userId }, select: { userId: true } },
  } satisfies Prisma.PromptInclude;
}

type PromptRow = Prisma.PromptGetPayload<{
  include: ReturnType<typeof promptInclude>;
}>;

// What the app passes around: no owner ID or soft-delete field.
export type PromptDTO = {
  id: string;
  /** The workspace it's in, or null for the user's own library. */
  workspaceId: string | null;
  /** The same workspace, with its name to show. */
  workspace: WorkspaceRef | null;
  title: string;
  body: string;
  description: string | null;
  folder: { id: string; name: string } | null;
  category: { id: string; name: string; color: string } | null;
  tags: { id: string; name: string }[];
  /** Whether the user looking at it starred it. Favorites are personal. */
  isFavorite: boolean;
  /** Copies and test runs, by anyone who can see it. */
  usageCount: number;
  lastUsedAt: Date | null;
  versionCount: number;
  createdAt: Date;
  updatedAt: Date;
};

function toDTO(row: PromptRow): PromptDTO {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    workspace: row.workspace,
    title: row.title,
    body: row.body,
    description: row.description,
    folder: row.folder,
    category: row.category,
    tags: row.tags.map(({ tag }) => tag),
    isFavorite: row.favorites.length > 0,
    usageCount: row.usageCount,
    lastUsedAt: row.lastUsedAt,
    versionCount: row._count.versions,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type Tx = Prisma.TransactionClient;

/**
 * Saves a new version after the latest one and returns its ID and number.
 * Call it inside a transaction that also updates the prompt's title and body.
 * `authorId` is the person making it.
 */
export async function addVersion(
  tx: Tx,
  promptId: string,
  data: {
    title: string;
    body: string;
    source: PromptVersionSource;
    note: string | null;
    authorId: string;
  },
): Promise<{ id: string; version: number }> {
  const latest = await tx.promptVersion.findFirst({
    where: { promptId },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  const version = (latest?.version ?? 0) + 1;
  const { id } = await tx.promptVersion.create({
    data: { promptId, version, ...data },
    select: { id: true },
  });
  return { id, version };
}

const MISSING = {
  folderId: "That folder doesn't exist.",
  categoryId: "That category doesn't exist.",
  tagIds: "One or more tags don't exist.",
} as const;

/** Checks that the folder, category and tags are in the library. */
async function assertReferencesIn(
  tx: Tx,
  library: Library,
  refs: {
    folderId?: string | null;
    categoryId?: string | null;
    tagIds?: string[];
  },
) {
  if (refs.folderId) {
    const found = await tx.folder.count({
      where: { id: refs.folderId, ...library },
    });
    if (!found) throw new InvalidReferenceError("folderId", MISSING.folderId);
  }
  if (refs.categoryId) {
    const found = await tx.category.count({
      where: { id: refs.categoryId, ...library },
    });
    if (!found) {
      throw new InvalidReferenceError("categoryId", MISSING.categoryId);
    }
  }
  if (refs.tagIds?.length) {
    const found = await tx.tag.count({
      where: { id: { in: refs.tagIds }, ...library },
    });
    if (found !== refs.tagIds.length) {
      throw new InvalidReferenceError(
        "tagIds",
        "One or more tags don't exist.",
      );
    }
  }
}

/**
 * The library of a folder, category or tag the user can see, for changes
 * that go by it. Throws InvalidReferenceError if they can't see it.
 */
async function libraryOfReference(
  tx: Tx,
  userId: string,
  field: keyof typeof MISSING,
  id: string,
): Promise<Library> {
  const where = { id, ...visibleTo(userId) };
  const row =
    field === "folderId"
      ? await tx.folder.findFirst({ where, select: librarySelect })
      : field === "categoryId"
        ? await tx.category.findFirst({ where, select: librarySelect })
        : await tx.tag.findFirst({ where, select: librarySelect });
  if (!row) throw new InvalidReferenceError(field, MISSING[field]);
  return libraryOf(row);
}

/**
 * A prompt's tag IDs with the tags typed by name added, creating the ones the
 * library doesn't have yet. Still at most the tag limit.
 */
async function withNewTags(
  tx: Tx,
  library: Library,
  userId: string,
  tagIds: string[],
  input: { newTags?: string[] },
): Promise<string[]> {
  const created = await tagIdsForNames(
    tx,
    library,
    input.newTags ?? [],
    userId,
  );
  const all = [...new Set([...tagIds, ...created])];
  if (all.length > PROMPT_LIMITS.tags) {
    throw new InvalidReferenceError(
      "tagIds",
      `Use at most ${PROMPT_LIMITS.tags} tags.`,
    );
  }
  return all;
}

/** Stars a prompt for the user, or unstars it. */
async function saveFavorite(
  tx: Tx,
  userId: string,
  promptId: string,
  isFavorite: boolean,
) {
  if (isFavorite) {
    await tx.promptFavorite.createMany({
      data: [{ userId, promptId }],
      skipDuplicates: true,
    });
  } else {
    await tx.promptFavorite.deleteMany({ where: { userId, promptId } });
  }
}

/**
 * The library a new prompt goes in: its folder's, or else the workspace
 * `workspaceId` names, or else the user's own. Throws InvalidReferenceError
 * for a folder they can't see, or one in another workspace than
 * `workspaceId`, and WorkspaceNotFoundError for a workspace they aren't in.
 */
async function libraryForNewPrompt(
  tx: Tx,
  userId: string,
  input: { folderId?: string | null; workspaceId?: string | null },
): Promise<Library> {
  if (!input.folderId) return libraryFor(userId, input.workspaceId, tx);
  const library = await libraryOfReference(
    tx,
    userId,
    "folderId",
    input.folderId,
  );
  if (input.workspaceId != null && library.workspaceId !== input.workspaceId) {
    throw new InvalidReferenceError("folderId", MISSING.folderId);
  }
  return library;
}

/**
 * Creates a prompt and its first version, in its folder's library, or else
 * in the workspace `workspaceId` names, or else the user's own library.
 */
export async function createPrompt(
  userId: string,
  input: CreatePromptInput,
): Promise<PromptDTO> {
  return prisma.$transaction(async (tx) => {
    const library = await libraryForNewPrompt(tx, userId, input);
    await assertReferencesIn(tx, library, input);
    const tagIds = await withNewTags(
      tx,
      library,
      userId,
      input.tagIds ?? [],
      input,
    );

    const row = await tx.prompt.create({
      data: {
        ...library,
        createdById: userId,
        title: input.title,
        body: input.body,
        description: input.description ?? null,
        folderId: input.folderId ?? null,
        categoryId: input.categoryId ?? null,
        ...(input.isFavorite && { favorites: { create: { userId } } }),
        versions: {
          create: {
            version: 1,
            title: input.title,
            body: input.body,
            source: "MANUAL",
            note: input.note ?? null,
            authorId: userId,
          },
        },
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
      },
      include: promptInclude(userId),
    });
    return toDTO(row);
  });
}

/**
 * One prompt, or null if it doesn't exist, the user can't see it, or it's in
 * the trash.
 */
export async function getPrompt(
  userId: string,
  id: string,
): Promise<PromptDTO | null> {
  const row = await prisma.prompt.findFirst({
    where: { id, deletedAt: null, ...visibleTo(userId) },
    include: promptInclude(userId),
  });
  return row ? toDTO(row) : null;
}

/** The library of a prompt the user can see. */
function libraryOfPrompt(userId: string, prompt: PromptDTO): Library {
  // Only its owner can see a prompt in someone's own library.
  return prompt.workspaceId !== null
    ? { ownerId: null, workspaceId: prompt.workspaceId }
    : { ownerId: userId, workspaceId: null };
}

/** A prompt and the folders above it, for the prompt's page. */
/** Someone who made a version, as history and the prompt's page show them. */
export type VersionAuthor = {
  id: string;
  name: string | null;
  image: string | null;
};

export type PromptDetails = {
  prompt: PromptDTO;
  /** The prompt's folder and its parents, top level first. Empty if unfiled. */
  folderTrail: FolderCrumb[];
  /**
   * Who made the current version, for a prompt in a workspace. Null in the
   * user's own library, where it's always them, and when it isn't known.
   */
  lastEditor: VersionAuthor | null;
};

export async function getPromptDetails(
  userId: string,
  id: string,
): Promise<PromptDetails | null> {
  const prompt = await getPrompt(userId, id);
  if (!prompt) return null;
  const [folders, latest] = await Promise.all([
    prompt.folder
      ? prisma.folder.findMany({
          where: libraryOfPrompt(userId, prompt),
          select: { id: true, name: true, parentId: true },
        })
      : [],
    prompt.workspaceId !== null
      ? prisma.promptVersion.findFirst({
          where: { promptId: id },
          orderBy: { version: "desc" },
          select: { author: { select: { id: true, name: true, image: true } } },
        })
      : null,
  ]);
  return {
    prompt,
    folderTrail: prompt.folder ? folderTrail(folders, prompt.folder.id) : [],
    lastEditor: latest?.author ?? null,
  };
}

/** "Title (copy)", shortened if needed to stay within the title limit. */
export function copyTitle(title: string): string {
  const suffix = " (copy)";
  const room = PROMPT_LIMITS.title - suffix.length;
  return `${title.length > room ? title.slice(0, room).trimEnd() : title}${suffix}`;
}

/**
 * Copies a prompt into a new one in the same library, with the same text,
 * description, folder, category and tags. The copy starts its own history at
 * version 1, isn't a favorite, and has no usage yet.
 */
export async function duplicatePrompt(
  userId: string,
  id: string,
): Promise<PromptDTO> {
  const original = await getPrompt(userId, id);
  if (!original) throw new PromptNotFoundError();
  return createPrompt(userId, {
    workspaceId: original.workspaceId,
    title: copyTitle(original.title),
    body: original.body,
    description: original.description,
    folderId: original.folder?.id ?? null,
    categoryId: original.category?.id ?? null,
    tagIds: original.tags.map((tag) => tag.id),
    note: `Duplicated from "${original.title.slice(0, 100)}"`,
  });
}

/**
 * Updates the fields that are present in `input`. A new version is saved only
 * when the title or body actually changes; moving, tagging or starring a prompt
 * doesn't create one. With `optimizationId`, a new version also accepts that
 * optimization run if it's still pending, and is marked as optimized. The
 * folder, category and tags must be in the prompt's library. Starring it
 * stars it only for the user.
 */
export async function updatePrompt(
  userId: string,
  id: string,
  input: UpdatePromptInput,
): Promise<PromptDTO> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.prompt.findFirst({
      where: { id, deletedAt: null, ...visibleTo(userId) },
      select: { title: true, body: true, ...librarySelect },
    });
    if (!existing) throw new PromptNotFoundError();
    const library = libraryOf(existing);

    await assertReferencesIn(tx, library, input);

    const title = input.title ?? existing.title;
    const body = input.body ?? existing.body;
    if (title !== existing.title || body !== existing.body) {
      // Saving Claude's suggestion from the editor accepts it, if it's still
      // undecided. Otherwise this is an ordinary edit.
      const accepted =
        input.optimizationId !== undefined &&
        (
          await tx.optimizationRun.updateMany({
            where: {
              id: input.optimizationId,
              promptId: id,
              status: "PENDING",
            },
            data: { status: "ACCEPTED" },
          })
        ).count === 1;
      const version = await addVersion(tx, id, {
        title,
        body,
        source: accepted ? "OPTIMIZED" : "MANUAL",
        note: input.note ?? null,
        authorId: userId,
      });
      if (accepted) {
        await tx.optimizationRun.update({
          where: { id: input.optimizationId },
          data: { resultVersionId: version.id },
        });
      }
    }

    // New tags without a full list of tags are added to the ones it has.
    if (input.tagIds !== undefined || input.newTags?.length) {
      const current =
        input.tagIds ??
        (
          await tx.promptTag.findMany({
            where: { promptId: id },
            select: { tagId: true },
          })
        ).map((tag) => tag.tagId);
      const tagIds = await withNewTags(tx, library, userId, current, input);
      await tx.promptTag.deleteMany({ where: { promptId: id } });
      await tx.promptTag.createMany({
        data: tagIds.map((tagId) => ({ promptId: id, tagId })),
      });
    }

    if (input.isFavorite !== undefined) {
      await saveFavorite(tx, userId, id, input.isFavorite);
    }

    const row = await tx.prompt.update({
      where: { id },
      data: {
        title,
        body,
        description: input.description,
        folderId: input.folderId,
        categoryId: input.categoryId,
      },
      include: promptInclude(userId),
    });
    return toDTO(row);
  });
}

// ---------------------------------------------------------------------------
// Version history
// ---------------------------------------------------------------------------

const versionSummarySelect = {
  id: true,
  version: true,
  title: true,
  source: true,
  note: true,
  createdAt: true,
  // Null for versions made before authors were recorded, or whose author
  // deleted their account.
  author: { select: { id: true, name: true, image: true } },
} satisfies Prisma.PromptVersionSelect;

/** A version in a prompt's history, without its text. */
export type VersionSummary = Prisma.PromptVersionGetPayload<{
  select: typeof versionSummarySelect;
}>;

/** A version with its text. */
export type VersionDTO = VersionSummary & { body: string };

export type PromptHistory = {
  /** `workspaceId` is null for a prompt in the user's own library. */
  prompt: { id: string; title: string; workspaceId: string | null };
  /** Every version, newest (the current one) first. */
  versions: VersionSummary[];
  /** The version being looked at: the one asked for, or else the current one. */
  selected: VersionDTO;
  /** The version it's compared with, if one was asked for and exists. */
  compared: VersionDTO | null;
  /** Whether the selected version's title and text match the prompt now. */
  sameAsCurrent: boolean;
};

/**
 * A prompt's versions, with the text of the one being looked at and of the
 * one it's compared with. Null if the user can't see the prompt or it's in
 * the trash. A version number that doesn't exist falls back to the current
 * version, or to no comparison.
 */
export async function getPromptHistory(
  userId: string,
  promptId: string,
  { version, compare }: { version?: number; compare?: number } = {},
): Promise<PromptHistory | null> {
  const [prompt, versions] = await Promise.all([
    prisma.prompt.findFirst({
      where: { id: promptId, deletedAt: null, ...visibleTo(userId) },
      select: { id: true, title: true, body: true, workspaceId: true },
    }),
    prisma.promptVersion.findMany({
      where: { promptId },
      orderBy: { version: "desc" },
      select: versionSummarySelect,
    }),
  ]);
  const current = versions[0];
  if (!prompt || !current) return null;

  const exists = (number: number) => versions.some((v) => v.version === number);
  const selectedNumber =
    version !== undefined && exists(version) ? version : current.version;
  const comparedNumber =
    compare !== undefined && compare !== selectedNumber && exists(compare)
      ? compare
      : null;

  const withText = await prisma.promptVersion.findMany({
    where: {
      promptId,
      version: {
        in: comparedNumber
          ? [selectedNumber, comparedNumber]
          : [selectedNumber],
      },
    },
    select: { ...versionSummarySelect, body: true },
  });
  const selected = withText.find((v) => v.version === selectedNumber);
  if (!selected) return null;

  return {
    prompt: {
      id: prompt.id,
      title: prompt.title,
      workspaceId: prompt.workspaceId,
    },
    versions,
    selected,
    compared: withText.find((v) => v.version === comparedNumber) ?? null,
    sameAsCurrent:
      selected.title === prompt.title && selected.body === prompt.body,
  };
}

/**
 * Makes an old version the current one by saving its title and text as a new
 * version, marked as restored. History is never rewritten: no version changes
 * or goes away. If the prompt already matches that version, nothing is saved.
 * Returns the number of the version that's now current.
 */
export async function restoreVersion(
  userId: string,
  promptId: string,
  version: number,
): Promise<{ version: number; restored: boolean }> {
  return prisma.$transaction(async (tx) => {
    const prompt = await tx.prompt.findFirst({
      where: { id: promptId, deletedAt: null, ...visibleTo(userId) },
      select: { title: true, body: true },
    });
    const old = prompt
      ? await tx.promptVersion.findUnique({
          where: { promptId_version: { promptId, version } },
          select: { title: true, body: true },
        })
      : null;
    if (!prompt || !old) throw new PromptNotFoundError();

    if (old.title === prompt.title && old.body === prompt.body) {
      const latest = await tx.promptVersion.findFirst({
        where: { promptId },
        orderBy: { version: "desc" },
        select: { version: true },
      });
      return { version: latest?.version ?? version, restored: false };
    }

    const { version: restoredAs } = await addVersion(tx, promptId, {
      title: old.title,
      body: old.body,
      source: "RESTORED",
      note: `Restored from version ${version}`,
      authorId: userId,
    });
    await tx.prompt.update({
      where: { id: promptId },
      data: { title: old.title, body: old.body },
    });
    return { version: restoredAs, restored: true };
  });
}

// ---------------------------------------------------------------------------
// Trash
// ---------------------------------------------------------------------------

// Moving a prompt to the trash and back isn't editing it, so both leave
// updatedAt alone and an undone delete puts the prompt back where it was in the
// "Last updated" sort. That's why they're raw SQL: Prisma sets an @updatedAt
// field on every update. Times are taken in UTC, like Prisma stores them.

/** Moves a prompt to the trash (soft delete). */
export async function deletePrompt(userId: string, id: string): Promise<void> {
  const count = await prisma.$executeRaw`
    UPDATE "Prompt"
    SET "deletedAt" = now() AT TIME ZONE 'UTC'
    WHERE "id" = ${id} AND ${visibleToSql(userId)} AND "deletedAt" IS NULL
  `;
  if (count === 0) throw new PromptNotFoundError();
}

/**
 * Takes a prompt out of the trash. Throws if it isn't in a trash the user can
 * see, including when it has been there longer than TRASH_DAYS.
 */
export async function restorePrompt(userId: string, id: string): Promise<void> {
  const count = await prisma.$executeRaw`
    UPDATE "Prompt"
    SET "deletedAt" = NULL
    WHERE "id" = ${id} AND ${visibleToSql(userId)}
      AND "deletedAt" >= (now() AT TIME ZONE 'UTC') - make_interval(days => ${TRASH_DAYS}::int)
  `;
  if (count === 0) throw new PromptNotFoundError();
}

/** A prompt in the trash. */
export type TrashItem = {
  id: string;
  title: string;
  body: string;
  versionCount: number;
  deletedAt: Date;
};

/**
 * A library's trash, most recently deleted first: the user's own, or a
 * workspace's they're in, which every member sees. Throws
 * WorkspaceNotFoundError otherwise.
 */
export async function listTrash(
  userId: string,
  workspaceId: string | null = null,
  now: Date = new Date(),
): Promise<TrashItem[]> {
  const library = await libraryFor(userId, workspaceId);
  const rows = await prisma.prompt.findMany({
    where: { ...library, deletedAt: { gte: trashCutoff(now) } },
    orderBy: [{ deletedAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      title: true,
      body: true,
      deletedAt: true,
      _count: { select: { versions: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    versionCount: row._count.versions,
    // Never null here: the query only finds deleted prompts.
    deletedAt: row.deletedAt ?? now,
  }));
}

/**
 * Deletes a prompt in the trash for good, with its versions and tags. Only
 * works on prompts already in the trash, so nothing is lost in one step.
 */
export async function deletePromptForever(
  userId: string,
  id: string,
): Promise<void> {
  const { count } = await prisma.prompt.deleteMany({
    where: { id, deletedAt: { not: null }, ...visibleTo(userId) },
  });
  if (count === 0) throw new PromptNotFoundError();
}

/**
 * Deletes, in every library, the prompts that have been in the trash longer
 * than TRASH_DAYS. Run daily by the cron job. Returns how many it deleted.
 */
export async function purgeExpiredTrash(
  now: Date = new Date(),
): Promise<number> {
  const { count } = await prisma.prompt.deleteMany({
    where: { deletedAt: { lt: trashCutoff(now) } },
  });
  return count;
}

/**
 * Counts a use of a prompt (a copy or a test run): one more use, and the
 * time of it, for the "Most used" and "Recently used" sorts. A workspace's
 * prompt counts everyone's uses. Using isn't editing, so this leaves
 * updatedAt alone and the prompt keeps its place in the "Last updated" sort.
 * That's why it's raw SQL: Prisma sets an @updatedAt field on every update.
 */
export async function recordPromptUse(
  userId: string,
  id: string,
): Promise<void> {
  // The columns have no time zone and Prisma keeps them in UTC, so the
  // timestamp is taken in UTC whatever the database's own time zone is.
  const count = await prisma.$executeRaw`
    UPDATE "Prompt"
    SET "usageCount" = "usageCount" + 1,
        "lastUsedAt" = now() AT TIME ZONE 'UTC'
    WHERE "id" = ${id} AND ${visibleToSql(userId)} AND "deletedAt" IS NULL
  `;
  if (count === 0) throw new PromptNotFoundError();
}

/**
 * Stars or unstars a prompt (not in the trash) for the user. Favorites are
 * personal: a teammate's star doesn't show for them. Starring isn't editing,
 * so the prompt keeps its place in the "Last updated" sort.
 */
export async function setPromptFavorite(
  userId: string,
  id: string,
  isFavorite: boolean,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const prompt = await tx.prompt.findFirst({
      where: { id, deletedAt: null, ...visibleTo(userId) },
      select: { id: true },
    });
    if (!prompt) throw new PromptNotFoundError();
    await saveFavorite(tx, userId, id, isFavorite);
  });
}

const lastUsed = { lastUsedAt: { sort: "desc", nulls: "last" } } as const;

// Each sort ends in the ID, so prompts that tie keep their order from page to
// page. Prompts that were never used come after the others in the usage sorts,
// most recently updated first.
const orderBy: Record<PromptSort, Prisma.PromptOrderByWithRelationInput[]> = {
  updated: [{ updatedAt: "desc" }, { id: "desc" }],
  created: [{ createdAt: "desc" }, { id: "desc" }],
  title: [{ title: "asc" }, { id: "asc" }],
  // Among prompts used as often, the one used last comes first.
  "most-used": [
    { usageCount: "desc" },
    lastUsed,
    { updatedAt: "desc" },
    { id: "desc" },
  ],
  "recently-used": [lastUsed, { updatedAt: "desc" }, { id: "desc" }],
};

/**
 * The sort the user chose last for their prompt lists, or undefined if they
 * haven't chosen one (or it's a sort that no longer exists).
 */
export async function getLibrarySort(
  userId: string,
): Promise<PromptSort | undefined> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { librarySort: true },
  });
  return isPromptSort(user?.librarySort) ? user.librarySort : undefined;
}

/** Remembers the sort the user chose, for lists opened without one. */
export async function setLibrarySort(
  userId: string,
  sort: PromptSort,
): Promise<void> {
  await prisma.user.update({
    where: { id: userId },
    data: { librarySort: sort },
  });
}

/** A prompt in a list. Search results also say which of its words matched. */
export type PromptListItem = PromptDTO & {
  /**
   * On a search result, the words in the prompt (title, tags, description or
   * body) that match the search, lowercased, for highlighting.
   */
  matches?: string[];
};

export type PromptPage = {
  items: PromptListItem[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

/**
 * Where a list of prompts looks: in one library, or with `everywhere`, in
 * every library the user can see. As Prisma `where` and as raw SQL.
 */
type ListScope = { where: Prisma.PromptWhereInput; sql: Prisma.Sql };

/**
 * A page of a library's prompts (not in the trash), filtered and sorted, or
 * with a search, the best matches first whatever the sort. The library is
 * the user's own, or a workspace's they're in; otherwise it throws
 * WorkspaceNotFoundError. With `everywhere`, it looks in every library the
 * user can see instead, such as for a search of everything, or their
 * favorites, wherever those are.
 */
export async function listPrompts(
  userId: string,
  params: ListPromptsParams,
  workspaceId: string | null = null,
  { everywhere = false }: { everywhere?: boolean } = {},
): Promise<PromptPage> {
  let scope: ListScope;
  if (everywhere) {
    scope = { where: visibleTo(userId), sql: visibleToSql(userId, "p") };
  } else {
    const library = await libraryFor(userId, workspaceId);
    scope = { where: library, sql: librarySql(library, "p") };
  }
  const filters: Prisma.PromptWhereInput = {
    ...(params.folderId !== undefined && { folderId: params.folderId }),
    ...(params.folderIds && { folderId: { in: params.folderIds } }),
    ...(params.categoryId !== undefined && { categoryId: params.categoryId }),
    ...(params.tagIds?.length &&
      (params.tagMatch === "all"
        ? { AND: params.tagIds.map((tagId) => ({ tags: { some: { tagId } } })) }
        : { tags: { some: { tagId: { in: params.tagIds } } } })),
    ...(params.favoritesOnly && { favorites: { some: { userId } } }),
  };
  // In an AND, as both the scope and the filters can be an OR.
  const where: Prisma.PromptWhereInput = {
    AND: [scope.where, { deletedAt: null }, filters],
  };

  const words = searchWords(params.search ?? "");
  if (words.length > 0) {
    return searchPrompts(userId, scope, params, words, {
      where,
      filtered: Object.keys(filters).length > 0,
    });
  }

  // Two independent queries rather than a batched $transaction: with the pg
  // adapter a batch sends both over one connection at once, which pg warns about.
  // A count that's a moment out of step with the page is fine here.
  const [rows, total] = await Promise.all([
    prisma.prompt.findMany({
      where,
      orderBy: orderBy[params.sort],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: promptInclude(userId),
    }),
    prisma.prompt.count({ where }),
  ]);

  return {
    items: rows.map(toDTO),
    total,
    page: params.page,
    pageSize: params.pageSize,
    hasMore: params.page * params.pageSize < total,
  };
}

/**
 * A search as SQL: a WITH clause that ends in `query`, a row with two
 * tsqueries. `every_word` matches prompts that have every word of the search,
 * `any_word` the words that match any of them, for highlighting.
 *
 * Each word is looked for as a prefix, since it may still be being typed, both
 * as its english stem ("emails" finds "email") and as written ("runn" finds
 * "running"). Prompts are indexed the same two ways; see the full_text_search
 * migration. Common words such as "the" and "of" are left out, unless the
 * search is nothing but those.
 *
 * The tsqueries are built from text, so only lexemes go into that text, and
 * those are letters and digits: `words` come from searchWords.
 */
function searchQuery(words: string[]): Prisma.Sql {
  return Prisma.sql`
    WITH word AS (
      SELECT ord,
        to_tsvector('english', w) AS stems,
        to_tsvector('simple', w) AS written
      FROM unnest(${words}::text[]) WITH ORDINALITY AS t(w, ord)
    ),
    kept AS (
      SELECT ord, stems || written AS lexemes
      FROM word
      WHERE written <> ''::tsvector
        AND (stems <> ''::tsvector
          OR NOT EXISTS (SELECT 1 FROM word WHERE stems <> ''::tsvector))
    ),
    term AS (
      SELECT ord,
        '(' || string_agg(DISTINCT quote_literal(l.lexeme) || ':*', ' | ') || ')'
          AS term
      FROM kept, unnest(kept.lexemes) AS l(lexeme)
      GROUP BY ord
    ),
    query AS (
      SELECT string_agg(term, ' & ' ORDER BY ord)::tsquery AS every_word,
        string_agg(term, ' | ' ORDER BY ord)::tsquery AS any_word
      FROM term
    )`;
}

/**
 * A page of a library's prompts that match a search, best match first: by
 * rank (title matches count most, then tags and description, then body), then
 * the most recently updated.
 */
async function searchPrompts(
  userId: string,
  scope: ListScope,
  params: ListPromptsParams,
  words: string[],
  { where, filtered }: { where: Prisma.PromptWhereInput; filtered: boolean },
): Promise<PromptPage> {
  const emptyPage = {
    items: [],
    total: 0,
    page: params.page,
    pageSize: params.pageSize,
    hasMore: false,
  };
  // With filters, search only the prompts they leave. Prisma writes that
  // query, so each filter is written once, for searching or not.
  const ids = filtered
    ? (await prisma.prompt.findMany({ where, select: { id: true } })).map(
        (row) => row.id,
      )
    : undefined;
  if (ids?.length === 0) return emptyPage;

  const query = searchQuery(words);
  const matching = Prisma.sql`
    ${scope.sql} AND p."deletedAt" IS NULL
    AND p."searchVector" @@ query.every_word
    ${ids ? Prisma.sql`AND p."id" = ANY(${ids}::text[])` : Prisma.empty}`;

  const [hits, counted] = await Promise.all([
    prisma.$queryRaw<{ id: string; matches: string[] }[]>`
      ${query},
      hit AS (
        SELECT p."id", p."searchVector", p."updatedAt",
          ts_rank(p."searchVector", query.every_word, 1) AS rank
        FROM "Prompt" p, query
        WHERE ${matching}
        ORDER BY rank DESC, p."updatedAt" DESC, p."id" DESC
        LIMIT ${params.pageSize} OFFSET ${(params.page - 1) * params.pageSize}
      )
      SELECT hit."id",
        -- The prompt's words that match: each indexed word (or stem) that,
        -- stemmed or as written, starts with one of the search's.
        ARRAY(
          SELECT DISTINCT l.lexeme
          FROM unnest(hit."searchVector") AS l(lexeme)
          WHERE (to_tsvector('english', l.lexeme) || to_tsvector('simple', l.lexeme))
            @@ query.any_word
        ) AS matches
      FROM hit, query
      ORDER BY hit.rank DESC, hit."updatedAt" DESC, hit."id" DESC`,
    prisma.$queryRaw<{ total: number }[]>`
      ${query}
      SELECT count(*)::int AS total FROM "Prompt" p, query WHERE ${matching}`,
  ]);
  const total = counted[0]?.total ?? 0;
  if (hits.length === 0) return { ...emptyPage, total };

  const rows = await prisma.prompt.findMany({
    where: { AND: [scope.where, { id: { in: hits.map((hit) => hit.id) } }] },
    include: promptInclude(userId),
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return {
    items: hits.flatMap(({ id, matches }) => {
      const row = byId.get(id);
      return row ? [{ ...toDTO(row), matches }] : [];
    }),
    total,
    page: params.page,
    pageSize: params.pageSize,
    hasMore: params.page * params.pageSize < total,
  };
}

/**
 * A library's folders, categories and tags, for the pickers in the prompt
 * form: the user's own, or a workspace's they're in. Throws
 * WorkspaceNotFoundError otherwise.
 */
export async function getPromptFormOptions(
  userId: string,
  workspaceId: string | null = null,
): Promise<PromptFormOptions> {
  const library = await libraryFor(userId, workspaceId);
  const [folders, categories, tags] = await Promise.all([
    prisma.folder.findMany({
      where: library,
      select: { id: true, name: true, parentId: true, sortOrder: true },
    }),
    prisma.category.findMany({
      where: library,
      select: { id: true, name: true, color: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.tag.findMany({
      where: library,
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);
  return { folders: folderOptions(folders), categories, tags };
}

// ---------------------------------------------------------------------------
// Bulk changes
// ---------------------------------------------------------------------------

// Changes to several prompts at once, from the list's selection or a single
// prompt's "Move to…". Each one only touches prompts the user can see that
// aren't in the trash, and returns how many it changed. A folder, category or
// tag only goes on prompts in its own library; the others are left as they
// are. Filing a prompt away isn't editing it, so like the trash these leave
// updatedAt alone (raw SQL).

const idList = (ids: string[]) => Prisma.join(ids);

/**
 * The prompts a bulk change to `refId` can touch: those in its library, or
 * with null, every prompt the user can see.
 */
async function bulkScope(
  tx: Tx,
  userId: string,
  field: "folderId" | "categoryId",
  refId: string | null,
): Promise<Prisma.Sql> {
  if (refId === null) return visibleToSql(userId);
  return librarySql(await libraryOfReference(tx, userId, field, refId));
}

/** Moves prompts into a folder, or out of any folder with null. */
export async function movePrompts(
  userId: string,
  ids: string[],
  folderId: string | null,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const scope = await bulkScope(tx, userId, "folderId", folderId);
    return tx.$executeRaw`
      UPDATE "Prompt" SET "folderId" = ${folderId}
      WHERE ${scope} AND "deletedAt" IS NULL
        AND "id" IN (${idList(ids)})`;
  });
}

/** Sets the category of prompts, or clears it with null. */
export async function setPromptsCategory(
  userId: string,
  ids: string[],
  categoryId: string | null,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    const scope = await bulkScope(tx, userId, "categoryId", categoryId);
    return tx.$executeRaw`
      UPDATE "Prompt" SET "categoryId" = ${categoryId}
      WHERE ${scope} AND "deletedAt" IS NULL
        AND "id" IN (${idList(ids)})`;
  });
}

/**
 * Moves prompts to another library, into the folder `folderId` there (null
 * for none): into a workspace, which shares them with its members, or back
 * to the user's own library (`workspaceId` null). They keep their versions,
 * and their category and tags become the library's with the same names (see
 * relocatePrompts). Prompts already in that library just move to the
 * folder. Throws WorkspaceNotFoundError for a workspace the user isn't in.
 */
export async function movePromptsToLibrary(
  userId: string,
  ids: string[],
  {
    workspaceId,
    folderId,
  }: { workspaceId: string | null; folderId: string | null },
): Promise<number> {
  return prisma.$transaction(
    async (tx) => {
      const target = await libraryFor(userId, workspaceId, tx);
      // So the folder can't be deleted meanwhile, and a category this
      // creates can't clash with another (see lockLibraries).
      if (folderId !== null) await lockLibraries(tx, "folders", target);
      await lockLibraries(tx, "categories", target);
      await assertReferencesIn(tx, target, { folderId });
      const prompts = await tx.prompt.findMany({
        where: { id: { in: ids }, deletedAt: null, ...visibleTo(userId) },
        select: { ...relocatedPromptSelect, ...librarySelect },
      });
      const there = prompts.filter((prompt) => sameLibrary(prompt, target));
      if (there.length > 0) {
        await tx.$executeRaw`
          UPDATE "Prompt" SET "folderId" = ${folderId}
          WHERE "id" IN (${idList(there.map((prompt) => prompt.id))})`;
      }
      await relocatePrompts(
        tx,
        userId,
        prompts.filter((prompt) => !sameLibrary(prompt, target)),
        target,
        folderId,
      );
      return prompts.length;
    },
    { timeout: 30_000 },
  );
}

export type AddTagResult = {
  /** Prompts that got the tag. */
  added: number;
  /** Prompts that already had it. */
  alreadyTagged: number;
  /** Prompts skipped because they have the most tags allowed. */
  full: number;
};

/** Adds a tag to prompts that don't have it, up to the tag limit. */
export async function addTagToPrompts(
  userId: string,
  ids: string[],
  tagId: string,
): Promise<AddTagResult> {
  return prisma.$transaction(async (tx) => {
    const library = await libraryOfReference(tx, userId, "tagIds", tagId);
    const prompts = await tx.prompt.findMany({
      where: { id: { in: ids }, ...library, deletedAt: null },
      select: {
        id: true,
        tags: { where: { tagId }, select: { tagId: true } },
        _count: { select: { tags: true } },
      },
    });
    const untagged = prompts.filter((prompt) => prompt.tags.length === 0);
    const room = untagged.filter(
      (prompt) => prompt._count.tags < PROMPT_LIMITS.tags,
    );
    await tx.promptTag.createMany({
      data: room.map((prompt) => ({ promptId: prompt.id, tagId })),
      skipDuplicates: true,
    });
    return {
      added: room.length,
      alreadyTagged: prompts.length - untagged.length,
      full: untagged.length - room.length,
    };
  });
}

/** Moves prompts to the trash. */
export async function deletePrompts(
  userId: string,
  ids: string[],
): Promise<number> {
  return prisma.$executeRaw`
    UPDATE "Prompt" SET "deletedAt" = now() AT TIME ZONE 'UTC'
    WHERE ${visibleToSql(userId)} AND "deletedAt" IS NULL
      AND "id" IN (${idList(ids)})`;
}

/** Takes prompts back out of the trash, if they're still in it. */
export async function restorePrompts(
  userId: string,
  ids: string[],
): Promise<number> {
  return prisma.$executeRaw`
    UPDATE "Prompt" SET "deletedAt" = NULL
    WHERE ${visibleToSql(userId)} AND "id" IN (${idList(ids)})
      AND "deletedAt" >= (now() AT TIME ZONE 'UTC') - make_interval(days => ${TRASH_DAYS}::int)`;
}
