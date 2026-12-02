import "server-only";

import { prisma } from "@/lib/db";
import { folderOptions } from "@/lib/folder-tree";
import { visibleTo } from "@/lib/library/scope";
import { listPromptsSchema } from "@/lib/prompts/schemas";
import { listPrompts } from "@/lib/prompts/service";
import { normalizeSearch, searchWords } from "@/lib/search";

import type { PaletteFolder, PaletteResults } from "./types";

/** How many prompts and folders the palette shows. */
export const PALETTE_LIMITS = { prompts: 8, folders: 5 } as const;

/**
 * What the command palette shows for a search: the best matching prompts,
 * as the library's search finds them, and folders whose path has every word.
 * With no search, the prompts updated most recently and no folders. It looks
 * in the user's own library and in their workspaces, and says which
 * workspace each result is in.
 */
export async function paletteResults(
  userId: string,
  query: string,
): Promise<PaletteResults> {
  const search = normalizeSearch(query);
  const [page, folders] = await Promise.all([
    listPrompts(
      userId,
      listPromptsSchema.parse({
        search,
        sort: "updated",
        pageSize: PALETTE_LIMITS.prompts,
      }),
      null,
      { everywhere: true },
    ),
    search
      ? prisma.folder.findMany({
          where: visibleTo(userId),
          select: {
            id: true,
            name: true,
            parentId: true,
            sortOrder: true,
            workspace: { select: { id: true, name: true } },
          },
        })
      : [],
  ]);

  const words = searchWords(search ?? "");
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  // Each library's folders with their paths, the user's own first.
  const libraries = [
    ...new Map(
      folders.map((folder) => [folder.workspace?.id ?? null, folder.workspace]),
    ),
  ].sort(([a], [b]) => (a === null ? -1 : b === null ? 1 : 0));
  const options: PaletteFolder[] = libraries.flatMap(([id, workspace]) =>
    folderOptions(
      folders.filter((folder) => (folder.workspace?.id ?? null) === id),
    ).map((option) => ({ ...option, workspace: workspace?.name ?? null })),
  );
  const matching = options
    .filter(({ path }) => {
      const text = path.toLowerCase();
      return words.every((word) => text.includes(word));
    })
    // Folders whose own name matches come before those that only sit in one.
    .map((option, order) => {
      const name = byId.get(option.id)!.name.toLowerCase();
      const own = words.every((word) => name.includes(word));
      return { option, rank: own ? 0 : 1, order };
    })
    .sort((a, b) => a.rank - b.rank || a.order - b.order)
    .slice(0, PALETTE_LIMITS.folders)
    .map(({ option }) => option);

  return {
    prompts: page.items.map((prompt) => ({
      id: prompt.id,
      title: prompt.title,
      body: prompt.body,
      folder: prompt.folder?.name ?? null,
      workspace: prompt.workspace?.name ?? null,
    })),
    folders: matching,
  };
}
