import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { addToOwnLibrary } from "@/lib/import-export/service";
import { PROMPT_LIMITS } from "@/lib/prompts/schemas";
import { searchWords } from "@/lib/search";

import { type CatalogAuthor, catalogAuthor } from "./attribution";
import { copyableItem, libraryCopy, libraryCopyNote } from "./copies";
import type { DiscoverParams } from "./discover-params";

// Reading the catalog for Discover (PRO-58), and copying an item into
// someone's library. The catalog is the same for everyone and nobody's data,
// so these take no user, except to copy; pages call them through
// ./queries.ts, which checks the session. Only items and sources whose
// `hiddenAt` is null are ever shown.

/** What Discover shows: items not hidden, from sources not hidden. */
const VISIBLE = {
  hiddenAt: null,
  source: { hiddenAt: null },
} satisfies Prisma.CatalogItemWhereInput;

const sourceSelect = {
  key: true,
  repo: true,
  stars: true,
} satisfies Prisma.CatalogSourceSelect;

const listSelect = {
  id: true,
  name: true,
  description: true,
  license: true,
  tags: true,
  source: { select: sourceSelect },
} satisfies Prisma.CatalogItemSelect;

export type CatalogSourceRef = { key: string; repo: string; stars: number };

export type CatalogListItem = {
  id: string;
  name: string;
  description: string;
  license: string | null;
  tags: string[];
  source: CatalogSourceRef;
  author: CatalogAuthor;
};

export type DiscoverPage = {
  /** The items that match, most stars first. */
  items: CatalogListItem[];
  /** Every workflow tag on Discover, A to Z, for the filter. */
  tags: string[];
  /** Every source on Discover, most stars first, for the filter. */
  sources: CatalogSourceRef[];
};

/** The words of a search, each in the item's name or description. */
function searchWhere(search: string | undefined) {
  return searchWords(search ?? "").map((word) => ({
    OR: [
      { name: { contains: word, mode: "insensitive" as const } },
      { description: { contains: word, mode: "insensitive" as const } },
    ],
  }));
}

/**
 * The items Discover lists for these params, sorted by their repo's stars
 * (until Trending replaces that, PRO-59), and what the filters offer.
 */
export async function getDiscoverPage(
  params: DiscoverParams,
): Promise<DiscoverPage> {
  const [rows, tagRows, sources] = await Promise.all([
    prisma.catalogItem.findMany({
      where: {
        ...VISIBLE,
        ...(params.tag !== undefined && { tags: { has: params.tag } }),
        ...(params.source !== undefined && { sourceKey: params.source }),
        AND: searchWhere(params.search),
      },
      orderBy: [{ source: { stars: "desc" } }, { name: "asc" }, { id: "asc" }],
      select: listSelect,
    }),
    prisma.catalogItem.findMany({ where: VISIBLE, select: { tags: true } }),
    prisma.catalogSource.findMany({
      where: { hiddenAt: null, items: { some: { hiddenAt: null } } },
      orderBy: [{ stars: "desc" }, { repo: "asc" }],
      select: sourceSelect,
    }),
  ]);
  return {
    items: rows.map((row) => ({
      ...row,
      author: catalogAuthor(row.source.key, row.source.repo),
    })),
    tags: [...new Set(tagRows.flatMap((row) => row.tags))].sort((a, b) =>
      a.localeCompare(b, "en"),
    ),
    sources,
  };
}

export type CatalogItemDetails = CatalogListItem & {
  path: string;
  /** Its SKILL.md, or null when its license doesn't let Discover copy it. */
  content: string | null;
  url: string;
  licenseUrl: string | null;
  /** When its source was last read from GitHub. */
  syncedAt: Date | null;
};

/** An item Discover shows, with its text if it may be copied, or null. */
export async function getCatalogItem(
  id: string,
): Promise<CatalogItemDetails | null> {
  const row = await prisma.catalogItem.findFirst({
    where: { id, ...VISIBLE },
    select: {
      ...listSelect,
      path: true,
      content: true,
      url: true,
      licenseUrl: true,
      source: { select: { ...sourceSelect, syncedAt: true } },
    },
  });
  if (!row) return null;
  const { syncedAt, ...source } = row.source;
  return {
    ...row,
    source,
    syncedAt,
    author: catalogAuthor(source.key, source.repo),
  };
}

/** Why an item couldn't be copied. */
export type CatalogCopyFailure =
  // It isn't on Discover: hidden, or never there.
  | "not_found"
  // Its license doesn't let Discover copy its text.
  | "link_only"
  // Its text is longer than a prompt can be.
  | "too_long";

export class CatalogCopyError extends Error {
  constructor(readonly reason: CatalogCopyFailure) {
    super(`Couldn't copy the catalog item: ${reason}`);
    this.name = "CatalogCopyError";
  }
}

/**
 * Adds an item to the user's own library as a prompt, unfiled, whose
 * description says where it came from (see libraryCopy). The copy isn't
 * linked to the item. Throws CatalogCopyError when it can't be copied.
 * Returns the new prompt's ID.
 */
export async function copyCatalogItemToOwnLibrary(
  userId: string,
  itemId: string,
  now = new Date(),
): Promise<string> {
  const item = await getCatalogItem(itemId);
  if (!item) throw new CatalogCopyError("not_found");
  const copyable = copyableItem(item);
  if (!copyable) throw new CatalogCopyError("link_only");
  const copy = libraryCopy(copyable);
  if (copy.body.length > PROMPT_LIMITS.body) {
    throw new CatalogCopyError("too_long");
  }
  return addToOwnLibrary(userId, copy, libraryCopyNote(copyable.repo), now);
}
