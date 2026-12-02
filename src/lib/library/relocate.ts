import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { tagIdsForNames } from "@/lib/tags/service";

import type { Library } from "./scope";

// Moving prompts to another library: from the user's own into a workspace,
// which shares them with its members, out of a workspace back to the user's
// own, or between workspaces. See movePromptsToLibrary and
// moveFolderToLibrary. A prompt keeps its versions, optimization runs and
// uses. Its category and tags become the new library's with the same names,
// created there if it doesn't have them. Moving isn't editing, so the
// prompts keep their "last updated" dates (raw SQL, as in the prompt service).

type Tx = Prisma.TransactionClient;

/** What relocatePrompts needs to know about a prompt. */
export const relocatedPromptSelect = {
  id: true,
  category: { select: { name: true, color: true } },
  tags: { select: { tag: { select: { name: true } } } },
} satisfies Prisma.PromptSelect;

export type RelocatedPrompt = Prisma.PromptGetPayload<{
  select: typeof relocatedPromptSelect;
}>;

/**
 * Puts prompts from another library in `target`, in the folder `folderId`
 * there (null for none), or in the folders they're in with `folderId` left
 * out, when those folders move too. Call it holding the "categories" lock
 * for `target` (see lockLibraries), so a category it creates can't clash
 * with one being created at the same time. `userId` is who's moving them,
 * recorded as having made any category or tag created.
 */
export async function relocatePrompts(
  tx: Tx,
  userId: string,
  prompts: RelocatedPrompt[],
  target: Library,
  folderId?: string | null,
): Promise<void> {
  if (prompts.length === 0) return;
  const ids = prompts.map((prompt) => prompt.id);

  // Categories by name, case aside, as category names are unique.
  const categories = await tx.category.findMany({
    where: target,
    select: { id: true, name: true, sortOrder: true },
  });
  const categoryIds = new Map(
    categories.map((category) => [category.name.toLowerCase(), category.id]),
  );
  let sortOrder = Math.max(-1, ...categories.map((c) => c.sortOrder));
  const byCategory = new Map<string | null, string[]>();
  for (const prompt of prompts) {
    let categoryId: string | null = null;
    if (prompt.category) {
      const key = prompt.category.name.toLowerCase();
      categoryId = categoryIds.get(key) ?? null;
      if (categoryId === null) {
        // A new category keeps its color, so it looks the same.
        ({ id: categoryId } = await tx.category.create({
          data: {
            ...target,
            createdById: userId,
            name: prompt.category.name,
            color: prompt.category.color,
            sortOrder: ++sortOrder,
          },
          select: { id: true },
        }));
        categoryIds.set(key, categoryId);
      }
    }
    const group = byCategory.get(categoryId);
    if (group) group.push(prompt.id);
    else byCategory.set(categoryId, [prompt.id]);
  }

  const folder =
    folderId === undefined
      ? Prisma.empty
      : Prisma.sql`, "folderId" = ${folderId}`;
  for (const [categoryId, group] of byCategory) {
    await tx.$executeRaw`
      UPDATE "Prompt"
      SET "ownerId" = ${target.ownerId}, "workspaceId" = ${target.workspaceId},
        "categoryId" = ${categoryId} ${folder}
      WHERE "id" IN (${Prisma.join(group)})`;
  }

  // Tags by name, which are already normalized.
  const names = [
    ...new Set(prompts.flatMap((p) => p.tags.map(({ tag }) => tag.name))),
  ];
  await tagIdsForNames(tx, target, names, userId);
  const tagIds = new Map(
    (
      await tx.tag.findMany({
        where: { ...target, name: { in: names } },
        select: { id: true, name: true },
      })
    ).map((tag) => [tag.name, tag.id]),
  );
  await tx.promptTag.deleteMany({ where: { promptId: { in: ids } } });
  await tx.promptTag.createMany({
    data: prompts.flatMap((prompt) =>
      prompt.tags.map(({ tag }) => ({
        promptId: prompt.id,
        tagId: tagIds.get(tag.name)!,
      })),
    ),
    skipDuplicates: true,
  });

  // Favorites are personal, and stay only for the people who can still see
  // the prompts.
  const keeps =
    target.workspaceId !== null
      ? Prisma.sql`"userId" IN (SELECT "userId" FROM "WorkspaceMember" WHERE "workspaceId" = ${target.workspaceId})`
      : Prisma.sql`"userId" = ${target.ownerId}`;
  await tx.$executeRaw`
    DELETE FROM "PromptFavorite"
    WHERE "promptId" IN (${Prisma.join(ids)}) AND NOT (${keeps})`;
}
