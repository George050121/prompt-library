import "server-only";

import { prisma } from "@/lib/db";
import { folderOptions } from "@/lib/folder-tree";
import { ownLibrary } from "@/lib/library/scope";
import { listPromptsSchema } from "@/lib/prompts/schemas";
import { listPrompts } from "@/lib/prompts/service";
import { normalizeSearch, searchWords } from "@/lib/search";

import type { PaletteResults } from "./types";

/** How many prompts and folders the palette shows. */
export const PALETTE_LIMITS = { prompts: 8, folders: 5 } as const;

/**
 * What the command palette shows for a search: the best matching prompts,
 * as the library's search finds them, and folders whose path has every word.
 * With no search, the prompts updated most recently and no folders. For now
 * it looks in the user's own library only.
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
    ),
    search
      ? prisma.folder.findMany({
          where: ownLibrary(userId),
          select: { id: true, name: true, parentId: true, sortOrder: true },
        })
      : [],
  ]);

  const words = searchWords(search ?? "");
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const matching = folderOptions(folders)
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
    })),
    folders: matching,
  };
}
