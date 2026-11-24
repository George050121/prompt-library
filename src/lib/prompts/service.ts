import "server-only";

import { Prisma, type PromptVersionSource } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  type FolderCrumb,
  folderOptions,
  folderTrail,
} from "@/lib/folder-tree";
import { tagIdsForNames } from "@/lib/tags/service";

import type { PromptFormOptions } from "./form-values";
import {
  type CreatePromptInput,
  type ListPromptsParams,
  PROMPT_LIMITS,
  type PromptSort,
  type UpdatePromptInput,
} from "./schemas";
import { TRASH_DAYS, trashCutoff } from "./trash";

// Data access for prompts. Every function takes the owner's user ID and only
// ever touches that user's rows, so another user's prompt is simply "not found".
// Callers get the ID from requireUser(); see queries.ts and actions.ts.

export class PromptNotFoundError extends Error {
  constructor() {
    super("Prompt not found.");
    this.name = "PromptNotFoundError";
  }
}

// A folder, category or tag ID that doesn't exist or belongs to someone else.
export class InvalidReferenceError extends Error {
  constructor(
    readonly field: "folderId" | "categoryId" | "tagIds",
    message: string,
  ) {
    super(message);
    this.name = "InvalidReferenceError";
  }
}

const promptInclude = {
  folder: { select: { id: true, name: true } },
  category: { select: { id: true, name: true, color: true } },
  tags: {
    select: { tag: { select: { id: true, name: true } } },
    orderBy: { tag: { name: "asc" } },
  },
  _count: { select: { versions: true } },
} satisfies Prisma.PromptInclude;

type PromptRow = Prisma.PromptGetPayload<{ include: typeof promptInclude }>;

// What the app passes around: no owner ID or soft-delete field.
export type PromptDTO = {
  id: string;
  title: string;
  body: string;
  description: string | null;
  folder: { id: string; name: string } | null;
  category: { id: string; name: string; color: string } | null;
  tags: { id: string; name: string }[];
  isFavorite: boolean;
  usageCount: number;
  lastUsedAt: Date | null;
  versionCount: number;
  createdAt: Date;
  updatedAt: Date;
};

function toDTO(row: PromptRow): PromptDTO {
  return {
    id: row.id,
    title: row.title,
    body: row.body,
    description: row.description,
    folder: row.folder,
    category: row.category,
    tags: row.tags.map(({ tag }) => tag),
    isFavorite: row.isFavorite,
    usageCount: row.usageCount,
    lastUsedAt: row.lastUsedAt,
    versionCount: row._count.versions,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type Tx = Prisma.TransactionClient;

/** Saves a new version after the latest one and returns its number. */
async function addVersion(
  tx: Tx,
  promptId: string,
  data: {
    title: string;
    body: string;
    source: PromptVersionSource;
    note: string | null;
  },
): Promise<number> {
  const latest = await tx.promptVersion.findFirst({
    where: { promptId },
    orderBy: { version: "desc" },
    select: { version: true },
  });
  const version = (latest?.version ?? 0) + 1;
  await tx.promptVersion.create({ data: { promptId, version, ...data } });
  return version;
}

async function assertReferencesOwned(
  tx: Tx,
  ownerId: string,
  refs: {
    folderId?: string | null;
    categoryId?: string | null;
    tagIds?: string[];
  },
) {
  if (refs.folderId) {
    const found = await tx.folder.count({
      where: { id: refs.folderId, ownerId },
    });
    if (!found)
      throw new InvalidReferenceError("folderId", "That folder doesn't exist.");
  }
  if (refs.categoryId) {
    const found = await tx.category.count({
      where: { id: refs.categoryId, ownerId },
    });
    if (!found)
      throw new InvalidReferenceError(
        "categoryId",
        "That category doesn't exist.",
      );
  }
  if (refs.tagIds?.length) {
    const found = await tx.tag.count({
      where: { id: { in: refs.tagIds }, ownerId },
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
 * A prompt's tag IDs with the tags typed by name added, creating the ones the
 * owner doesn't have yet. Still at most the tag limit.
 */
async function withNewTags(
  tx: Tx,
  ownerId: string,
  tagIds: string[],
  input: { newTags?: string[] },
): Promise<string[]> {
  const created = await tagIdsForNames(tx, ownerId, input.newTags ?? []);
  const all = [...new Set([...tagIds, ...created])];
  if (all.length > PROMPT_LIMITS.tags) {
    throw new InvalidReferenceError(
      "tagIds",
      `Use at most ${PROMPT_LIMITS.tags} tags.`,
    );
  }
  return all;
}

/** Creates a prompt and its first version. */
export async function createPrompt(
  ownerId: string,
  input: CreatePromptInput,
): Promise<PromptDTO> {
  return prisma.$transaction(async (tx) => {
    await assertReferencesOwned(tx, ownerId, input);
    const tagIds = await withNewTags(tx, ownerId, input.tagIds ?? [], input);

    const row = await tx.prompt.create({
      data: {
        ownerId,
        title: input.title,
        body: input.body,
        description: input.description ?? null,
        folderId: input.folderId ?? null,
        categoryId: input.categoryId ?? null,
        isFavorite: input.isFavorite ?? false,
        versions: {
          create: {
            version: 1,
            title: input.title,
            body: input.body,
            source: "MANUAL",
            note: input.note ?? null,
          },
        },
        tags: { create: tagIds.map((tagId) => ({ tagId })) },
      },
      include: promptInclude,
    });
    return toDTO(row);
  });
}

/** One prompt, or null if it doesn't exist, isn't the owner's, or is in the trash. */
export async function getPrompt(
  ownerId: string,
  id: string,
): Promise<PromptDTO | null> {
  const row = await prisma.prompt.findFirst({
    where: { id, ownerId, deletedAt: null },
    include: promptInclude,
  });
  return row ? toDTO(row) : null;
}

/** A prompt and the folders above it, for the prompt's page. */
export type PromptDetails = {
  prompt: PromptDTO;
  /** The prompt's folder and its parents, top level first. Empty if unfiled. */
  folderTrail: FolderCrumb[];
};

export async function getPromptDetails(
  ownerId: string,
  id: string,
): Promise<PromptDetails | null> {
  const [prompt, folders] = await Promise.all([
    getPrompt(ownerId, id),
    prisma.folder.findMany({
      where: { ownerId },
      select: { id: true, name: true, parentId: true },
    }),
  ]);
  if (!prompt) return null;
  return {
    prompt,
    folderTrail: prompt.folder ? folderTrail(folders, prompt.folder.id) : [],
  };
}

/** "Title (copy)", shortened if needed to stay within the title limit. */
export function copyTitle(title: string): string {
  const suffix = " (copy)";
  const room = PROMPT_LIMITS.title - suffix.length;
  return `${title.length > room ? title.slice(0, room).trimEnd() : title}${suffix}`;
}

/**
 * Copies a prompt into a new one with the same text, description, folder,
 * category and tags. The copy starts its own history at version 1, isn't a
 * favorite, and has no usage yet.
 */
export async function duplicatePrompt(
  ownerId: string,
  id: string,
): Promise<PromptDTO> {
  const original = await getPrompt(ownerId, id);
  if (!original) throw new PromptNotFoundError();
  return createPrompt(ownerId, {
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
 * doesn't create one.
 */
export async function updatePrompt(
  ownerId: string,
  id: string,
  input: UpdatePromptInput,
): Promise<PromptDTO> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.prompt.findFirst({
      where: { id, ownerId, deletedAt: null },
      select: { title: true, body: true },
    });
    if (!existing) throw new PromptNotFoundError();

    await assertReferencesOwned(tx, ownerId, input);

    const title = input.title ?? existing.title;
    const body = input.body ?? existing.body;
    if (title !== existing.title || body !== existing.body) {
      await addVersion(tx, id, {
        title,
        body,
        source: "MANUAL",
        note: input.note ?? null,
      });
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
      const tagIds = await withNewTags(tx, ownerId, current, input);
      await tx.promptTag.deleteMany({ where: { promptId: id } });
      await tx.promptTag.createMany({
        data: tagIds.map((tagId) => ({ promptId: id, tagId })),
      });
    }

    const row = await tx.prompt.update({
      where: { id },
      data: {
        title,
        body,
        description: input.description,
        folderId: input.folderId,
        categoryId: input.categoryId,
        isFavorite: input.isFavorite,
      },
      include: promptInclude,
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
} satisfies Prisma.PromptVersionSelect;

/** A version in a prompt's history, without its text. */
export type VersionSummary = Prisma.PromptVersionGetPayload<{
  select: typeof versionSummarySelect;
}>;

/** A version with its text. */
export type VersionDTO = VersionSummary & { body: string };

export type PromptHistory = {
  prompt: { id: string; title: string };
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
 * one it's compared with. Null if the prompt isn't the owner's or is in the
 * trash. A version number that doesn't exist falls back to the current
 * version, or to no comparison.
 */
export async function getPromptHistory(
  ownerId: string,
  promptId: string,
  { version, compare }: { version?: number; compare?: number } = {},
): Promise<PromptHistory | null> {
  const [prompt, versions] = await Promise.all([
    prisma.prompt.findFirst({
      where: { id: promptId, ownerId, deletedAt: null },
      select: { id: true, title: true, body: true },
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
    prompt: { id: prompt.id, title: prompt.title },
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
  ownerId: string,
  promptId: string,
  version: number,
): Promise<{ version: number; restored: boolean }> {
  return prisma.$transaction(async (tx) => {
    const prompt = await tx.prompt.findFirst({
      where: { id: promptId, ownerId, deletedAt: null },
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

    const restoredAs = await addVersion(tx, promptId, {
      title: old.title,
      body: old.body,
      source: "RESTORED",
      note: `Restored from version ${version}`,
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
export async function deletePrompt(ownerId: string, id: string): Promise<void> {
  const count = await prisma.$executeRaw`
    UPDATE "Prompt"
    SET "deletedAt" = now() AT TIME ZONE 'UTC'
    WHERE "id" = ${id} AND "ownerId" = ${ownerId} AND "deletedAt" IS NULL
  `;
  if (count === 0) throw new PromptNotFoundError();
}

/**
 * Takes a prompt out of the trash. Throws if it isn't in the owner's trash,
 * including when it has been there longer than TRASH_DAYS.
 */
export async function restorePrompt(
  ownerId: string,
  id: string,
): Promise<void> {
  const count = await prisma.$executeRaw`
    UPDATE "Prompt"
    SET "deletedAt" = NULL
    WHERE "id" = ${id} AND "ownerId" = ${ownerId}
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

/** The owner's trash, most recently deleted first. */
export async function listTrash(
  ownerId: string,
  now: Date = new Date(),
): Promise<TrashItem[]> {
  const rows = await prisma.prompt.findMany({
    where: { ownerId, deletedAt: { gte: trashCutoff(now) } },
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
  ownerId: string,
  id: string,
): Promise<void> {
  const { count } = await prisma.prompt.deleteMany({
    where: { id, ownerId, deletedAt: { not: null } },
  });
  if (count === 0) throw new PromptNotFoundError();
}

/**
 * Deletes, for every user, the prompts that have been in the trash longer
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
 * Counts a copy of a prompt: one more use, and the time of it. Copying isn't
 * editing, so this leaves updatedAt alone and the prompt keeps its place in
 * the "Last updated" sort. That's why it's raw SQL: Prisma sets an @updatedAt
 * field on every update.
 */
export async function recordPromptUse(
  ownerId: string,
  id: string,
): Promise<void> {
  // The columns have no time zone and Prisma keeps them in UTC, so the
  // timestamp is taken in UTC whatever the database's own time zone is.
  const count = await prisma.$executeRaw`
    UPDATE "Prompt"
    SET "usageCount" = "usageCount" + 1,
        "lastUsedAt" = now() AT TIME ZONE 'UTC'
    WHERE "id" = ${id} AND "ownerId" = ${ownerId} AND "deletedAt" IS NULL
  `;
  if (count === 0) throw new PromptNotFoundError();
}

const orderBy: Record<PromptSort, Prisma.PromptOrderByWithRelationInput[]> = {
  updated: [{ updatedAt: "desc" }, { id: "desc" }],
  created: [{ createdAt: "desc" }, { id: "desc" }],
  title: [{ title: "asc" }, { id: "asc" }],
};

export type PromptPage = {
  items: PromptDTO[];
  total: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
};

/** A page of the owner's prompts (not in the trash), filtered and sorted. */
export async function listPrompts(
  ownerId: string,
  params: ListPromptsParams,
): Promise<PromptPage> {
  const where: Prisma.PromptWhereInput = {
    ownerId,
    deletedAt: null,
    ...(params.folderId !== undefined && { folderId: params.folderId }),
    ...(params.folderIds && { folderId: { in: params.folderIds } }),
    ...(params.categoryId !== undefined && { categoryId: params.categoryId }),
    ...(params.tagIds?.length &&
      (params.tagMatch === "all"
        ? { AND: params.tagIds.map((tagId) => ({ tags: { some: { tagId } } })) }
        : { tags: { some: { tagId: { in: params.tagIds } } } })),
    ...(params.favoritesOnly && { isFavorite: true }),
  };

  // Two independent queries rather than a batched $transaction: with the pg
  // adapter a batch sends both over one connection at once, which pg warns about.
  // A count that's a moment out of step with the page is fine here.
  const [rows, total] = await Promise.all([
    prisma.prompt.findMany({
      where,
      orderBy: orderBy[params.sort],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: promptInclude,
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

/** The owner's folders, categories and tags, for the pickers in the prompt form. */
export async function getPromptFormOptions(
  ownerId: string,
): Promise<PromptFormOptions> {
  const [folders, categories, tags] = await Promise.all([
    prisma.folder.findMany({
      where: { ownerId },
      select: { id: true, name: true, parentId: true, sortOrder: true },
    }),
    prisma.category.findMany({
      where: { ownerId },
      select: { id: true, name: true, color: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    prisma.tag.findMany({
      where: { ownerId },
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
// prompt's "Move to…". Each one only touches the owner's prompts that aren't in
// the trash, and returns how many it changed. Filing a prompt away isn't
// editing it, so like the trash these leave updatedAt alone (raw SQL).

const idList = (ids: string[]) => Prisma.join(ids);

/** Moves prompts into a folder, or out of any folder with null. */
export async function movePrompts(
  ownerId: string,
  ids: string[],
  folderId: string | null,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await assertReferencesOwned(tx, ownerId, { folderId });
    return tx.$executeRaw`
      UPDATE "Prompt" SET "folderId" = ${folderId}
      WHERE "ownerId" = ${ownerId} AND "deletedAt" IS NULL
        AND "id" IN (${idList(ids)})`;
  });
}

/** Sets the category of prompts, or clears it with null. */
export async function setPromptsCategory(
  ownerId: string,
  ids: string[],
  categoryId: string | null,
): Promise<number> {
  return prisma.$transaction(async (tx) => {
    await assertReferencesOwned(tx, ownerId, { categoryId });
    return tx.$executeRaw`
      UPDATE "Prompt" SET "categoryId" = ${categoryId}
      WHERE "ownerId" = ${ownerId} AND "deletedAt" IS NULL
        AND "id" IN (${idList(ids)})`;
  });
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
  ownerId: string,
  ids: string[],
  tagId: string,
): Promise<AddTagResult> {
  return prisma.$transaction(async (tx) => {
    await assertReferencesOwned(tx, ownerId, { tagIds: [tagId] });
    const prompts = await tx.prompt.findMany({
      where: { id: { in: ids }, ownerId, deletedAt: null },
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
  ownerId: string,
  ids: string[],
): Promise<number> {
  return prisma.$executeRaw`
    UPDATE "Prompt" SET "deletedAt" = now() AT TIME ZONE 'UTC'
    WHERE "ownerId" = ${ownerId} AND "deletedAt" IS NULL
      AND "id" IN (${idList(ids)})`;
}

/** Takes prompts back out of the trash, if they're still in it. */
export async function restorePrompts(
  ownerId: string,
  ids: string[],
): Promise<number> {
  return prisma.$executeRaw`
    UPDATE "Prompt" SET "deletedAt" = NULL
    WHERE "ownerId" = ${ownerId} AND "id" IN (${idList(ids)})
      AND "deletedAt" >= (now() AT TIME ZONE 'UTC') - make_interval(days => ${TRASH_DAYS}::int)`;
}
