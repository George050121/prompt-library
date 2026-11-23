import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";

// Data access for tags. Every function takes the owner's user ID and only
// touches that user's tags, so another user's tag is simply "not found".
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

/** The owner's tags by name, with prompt counts. One query. */
export async function listTags(ownerId: string): Promise<TagWithCount[]> {
  const rows = await prisma.tag.findMany({
    where: { ownerId },
    orderBy: { name: "asc" },
    select: { ...tagSelect, _count: { select: activePrompts } },
  });
  return rows.map(({ _count, ...tag }) => ({
    ...tag,
    promptCount: _count.prompts,
  }));
}

/** One of the owner's tags, or null. */
export async function getTag(
  ownerId: string,
  id: string,
): Promise<TagDTO | null> {
  return prisma.tag.findFirst({ where: { id, ownerId }, select: tagSelect });
}

/**
 * Renames a tag. The name is already normalized (see tagNameSchema). If
 * another tag has that name, merging is the way to combine them.
 */
export async function renameTag(
  ownerId: string,
  id: string,
  name: string,
): Promise<TagDTO> {
  return prisma.$transaction(async (tx) => {
    const tag = await tx.tag.findFirst({ where: { id, ownerId } });
    if (!tag) throw new TagNotFoundError();
    if (tag.name === name) return { id, name };
    const taken = await tx.tag.findFirst({
      where: { ownerId, name, id: { not: id } },
    });
    if (taken) {
      throw new TagRuleError(
        "name",
        `There’s already a tag called #${name}. Merge them instead.`,
      );
    }
    return tx.tag.update({
      where: { id, ownerId },
      data: { name },
      select: tagSelect,
    });
  });
}

/**
 * Merges one tag into another: every prompt with the first gets the second,
 * and the first is deleted. Returns how many prompts had the first tag,
 * leaving out the trash.
 */
export async function mergeTags(
  ownerId: string,
  sourceId: string,
  targetId: string,
): Promise<{ prompts: number }> {
  if (sourceId === targetId) {
    throw new TagRuleError("targetId", "Choose a different tag to merge into.");
  }
  return prisma.$transaction(async (tx) => {
    const tags = await tx.tag.findMany({
      where: { ownerId, id: { in: [sourceId, targetId] } },
      select: { id: true },
    });
    if (!tags.some((tag) => tag.id === sourceId)) throw new TagNotFoundError();
    if (!tags.some((tag) => tag.id === targetId)) {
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
  ownerId: string,
  id: string,
): Promise<{ prompts: number }> {
  return prisma.$transaction(async (tx) => {
    const tag = await tx.tag.findFirst({
      where: { id, ownerId },
      select: { _count: { select: activePrompts } },
    });
    if (!tag) throw new TagNotFoundError();
    await tx.tag.delete({ where: { id } });
    return { prompts: tag._count.prompts };
  });
}

/**
 * The IDs of tags with these names, creating the ones the owner doesn't have
 * yet. For saving a prompt with tags typed into its form. Names must already
 * be normalized.
 */
export async function tagIdsForNames(
  tx: Prisma.TransactionClient,
  ownerId: string,
  names: string[],
): Promise<string[]> {
  const unique = [...new Set(names)];
  if (unique.length === 0) return [];
  await tx.tag.createMany({
    data: unique.map((name) => ({ ownerId, name })),
    skipDuplicates: true,
  });
  const tags = await tx.tag.findMany({
    where: { ownerId, name: { in: unique } },
    select: { id: true },
  });
  return tags.map((tag) => tag.id);
}
