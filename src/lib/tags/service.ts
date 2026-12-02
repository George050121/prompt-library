import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import {
  type Library,
  libraryFor,
  libraryOf,
  librarySelect,
  sameLibrary,
  visibleTo,
} from "@/lib/library/scope";
import type { WorkspaceRef } from "@/lib/library/types";

// Data access for tags. Every function takes the signed-in user's ID and
// only touches tags they can see: their own library's and their workspaces'
// (see src/lib/library/scope.ts). Any other tag is simply "not found". Each
// library has its own tags.
// Tags are attached to prompts through PromptTag rows, so changing them never
// changes a prompt's "last updated" date.

export class TagNotFoundError extends Error {
  constructor() {
    super("Tag not found.");
    this.name = "TagNotFoundError";
  }
}

/** A change the tag rules don't allow. `field` is the input it's about. */
export class TagRuleError extends Error {
  constructor(
    readonly field: "name" | "targetId",
    message: string,
  ) {
    super(message);
    this.name = "TagRuleError";
  }
}

export type TagDTO = { id: string; name: string };

/** A tag with the number of prompts that have it, leaving out the trash. */
export type TagWithCount = TagDTO & { promptCount: number };

const tagSelect = { id: true, name: true } satisfies Prisma.TagSelect;
const activePrompts = {
  prompts: { where: { prompt: { deletedAt: null } } },
} satisfies Prisma.TagCountOutputTypeSelect;

/**
 * A library's tags by name, with prompt counts: the user's own, or a
 * workspace's they're in. Throws WorkspaceNotFoundError otherwise.
 */
export async function listTags(
  userId: string,
  workspaceId: string | null = null,
): Promise<TagWithCount[]> {
  const library = await libraryFor(userId, workspaceId);
  const rows = await prisma.tag.findMany({
    where: library,
    orderBy: { name: "asc" },
    select: { ...tagSelect, _count: { select: activePrompts } },
  });
  return rows.map(({ _count, ...tag }) => ({
    ...tag,
    promptCount: _count.prompts,
  }));
}

/** A tag the user can see, with the workspace it's in, or null. */
export async function getTag(
  userId: string,
  id: string,
): Promise<(TagDTO & { workspace: WorkspaceRef | null }) | null> {
  return prisma.tag.findFirst({
    where: { id, ...visibleTo(userId) },
    select: { ...tagSelect, workspace: { select: { id: true, name: true } } },
  });
}

/**
 * Renames a tag. The name is already normalized (see tagNameSchema). If
 * another tag has that name, merging is the way to combine them.
 */
export async function renameTag(
  userId: string,
  id: string,
  name: string,
): Promise<TagDTO> {
  return prisma.$transaction(async (tx) => {
    const tag = await tx.tag.findFirst({
      where: { id, ...visibleTo(userId) },
      select: { name: true, ...librarySelect },
    });
    if (!tag) throw new TagNotFoundError();
    if (tag.name === name) return { id, name };
    const taken = await tx.tag.findFirst({
      where: { ...libraryOf(tag), name, id: { not: id } },
    });
    if (taken) {
      throw new TagRuleError(
        "name",
        `There’s already a tag called #${name}. Merge them instead.`,
      );
    }
    return tx.tag.update({
      where: { id },
      data: { name },
      select: tagSelect,
    });
  });
}

/**
 * Merges one tag into another in the same library: every prompt with the
 * first gets the second, and the first is deleted. Returns how many prompts
 * had the first tag, leaving out the trash.
 */
export async function mergeTags(
  userId: string,
  sourceId: string,
  targetId: string,
): Promise<{ prompts: number }> {
  if (sourceId === targetId) {
    throw new TagRuleError("targetId", "Choose a different tag to merge into.");
  }
  return prisma.$transaction(async (tx) => {
    const tags = await tx.tag.findMany({
      where: { id: { in: [sourceId, targetId] }, ...visibleTo(userId) },
      select: { id: true, ...librarySelect },
    });
    const source = tags.find((tag) => tag.id === sourceId);
    if (!source) throw new TagNotFoundError();
    const target = tags.find((tag) => tag.id === targetId);
    // Another library's tag can't be merged into: its prompts are elsewhere.
    if (!target || !sameLibrary(source, target)) {
      throw new TagRuleError("targetId", "That tag doesn't exist.");
    }

    const tagged = await tx.promptTag.findMany({
      where: { tagId: sourceId },
      select: { promptId: true, prompt: { select: { deletedAt: true } } },
    });
    await tx.promptTag.createMany({
      data: tagged.map(({ promptId }) => ({ promptId, tagId: targetId })),
      skipDuplicates: true,
    });
    // Deleting the tag removes it from its prompts too.
    await tx.tag.delete({ where: { id: sourceId } });
    return {
      prompts: tagged.filter(({ prompt }) => prompt.deletedAt === null).length,
    };
  });
}

/**
 * Deletes a tag and takes it off every prompt. Returns how many prompts had
 * it, leaving out the trash.
 */
export async function deleteTag(
  userId: string,
  id: string,
): Promise<{ prompts: number }> {
  return prisma.$transaction(async (tx) => {
    const tag = await tx.tag.findFirst({
      where: { id, ...visibleTo(userId) },
      select: { _count: { select: activePrompts } },
    });
    if (!tag) throw new TagNotFoundError();
    await tx.tag.delete({ where: { id } });
    return { prompts: tag._count.prompts };
  });
}

/**
 * The IDs of a library's tags with these names, creating the ones it doesn't
 * have yet, as made by `userId`. For saving a prompt with tags typed into its
 * form. Names must already be normalized.
 */
export async function tagIdsForNames(
  tx: Prisma.TransactionClient,
  library: Library,
  names: string[],
  userId: string,
): Promise<string[]> {
  const unique = [...new Set(names)];
  if (unique.length === 0) return [];
  await tx.tag.createMany({
    data: unique.map((name) => ({ ...library, name, createdById: userId })),
    skipDuplicates: true,
  });
  const tags = await tx.tag.findMany({
    where: { ...library, name: { in: unique } },
    select: { id: true },
  });
  return tags.map((tag) => tag.id);
}
