import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { addToOwnLibrary } from "@/lib/import-export/service";
import { PROMPT_LIMITS } from "@/lib/prompts/schemas";
import { searchWords } from "@/lib/search";

import { type CatalogAuthor, catalogAuthor } from "./attribution";
import { copyableItem, libraryCopy, libraryCopyNote } from "./copies";
import {
  type DiscoverParams,
  discoverSort,
  hasDiscoverFilters,
} from "./discover-params";
import { type CatalogVideo, readVideos } from "./videos";

// Reading the catalog for Discover (PRO-58), and copying an item into
// someone's library, which Trending counts (PRO-59), with each item's videos
// (PRO-60). The catalog is the same
// for everyone and nobody's data, so these take no user, except to copy;
// pages call them through ./queries.ts, which checks the session. Only items
// and sources whose `hiddenAt` is null are ever shown.

/** How many days of adds Trending counts. */
export const TRENDING_DAYS = 7;

/** How many items Trending this week shows. */
export const TRENDING_SIZE = 5;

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
  videos: true,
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
  /** How many videos show how to use it, for the card's badge. */
  videoCount: number;
};

/** A row read with listSelect, as Discover lists it. */
function listItem<
  Row extends { videos: Prisma.JsonValue; source: CatalogSourceRef },
>({
  videos,
  ...row
}: Row): Omit<Row, "videos"> & { author: CatalogAuthor; videoCount: number } {
  return {
    ...row,
    author: catalogAuthor(row.source.key, row.source.repo),
    videoCount: readVideos(videos).length,
  };
}

/** An item in Discover's list, with what Trending counts. */
export type DiscoverItem = CatalogListItem & {
  /** How many people added it to their library in the last 7 days. */
  addsThisWeek: number;
};

export type DiscoverPage = {
  /** The items that match, in the params' sort. */
  items: DiscoverItem[];
  /**
   * Trending this week: up to 5 items added in the last 7 days, highest
   * score first. Empty when the page is searched or filtered.
   */
  trending: DiscoverItem[];
  /** Every workflow tag on Discover, A to Z, for the filter. */
  tags: string[];
  /** Every source on Discover, most stars first, for the filter. */
  sources: CatalogSourceRef[];
};

type TrendingRow = { id: string; adds: number; score: number };

/**
 * Every item Discover shows, with its adds in the 7 days before `now` and
 * its trending score, highest first. The score is those adds plus the log
 * (base 10) of its source's stars plus one, so one add this week counts as
 * much as ten times the stars, and a huge repo doesn't always win. With no
 * adds it's the stars' order. Ties go to more stars, then the name.
 */
export async function getTrendingScores(
  now = new Date(),
): Promise<TrendingRow[]> {
  const since = new Date(now.getTime() - TRENDING_DAYS * 24 * 60 * 60 * 1000);
  // Prisma keeps times in UTC in columns without a time zone; the cast reads
  // `since` the same way whatever the connection's time zone is.
  return prisma.$queryRaw<TrendingRow[]>`
    SELECT
      i."id",
      COUNT(a."userId")::int AS "adds",
      (COUNT(a."userId") + LOG(s."stars" + 1.0))::float8 AS "score"
    FROM "CatalogItem" AS i
    JOIN "CatalogSource" AS s ON s."key" = i."sourceKey"
    LEFT JOIN "CatalogAdd" AS a
      ON a."itemId" = i."id"
      AND a."createdAt" > (${since.toISOString()}::timestamptz AT TIME ZONE 'UTC')
      AND a."createdAt" <= (${now.toISOString()}::timestamptz AT TIME ZONE 'UTC')
    WHERE i."hiddenAt" IS NULL AND s."hiddenAt" IS NULL
    GROUP BY i."id", s."stars"
    ORDER BY "score" DESC, s."stars" DESC, i."name" ASC, i."id" ASC
  `;
}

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
 * The items Discover lists for these params, in their sort: Trending (see
 * getTrendingScores), most stars, or newest to the catalog. Also Trending
 * this week, unless the page is searched or filtered, and what the filters
 * offer.
 */
export async function getDiscoverPage(
  params: DiscoverParams,
  now = new Date(),
): Promise<DiscoverPage> {
  const sort = discoverSort(params);
  const [rows, scores, tagRows, sources] = await Promise.all([
    prisma.catalogItem.findMany({
      where: {
        ...VISIBLE,
        ...(params.tag !== undefined && { tags: { has: params.tag } }),
        ...(params.source !== undefined && { sourceKey: params.source }),
        AND: searchWhere(params.search),
      },
      orderBy:
        sort === "newest"
          ? [{ createdAt: "desc" }, { name: "asc" }, { id: "asc" }]
          : [{ source: { stars: "desc" } }, { name: "asc" }, { id: "asc" }],
      select: listSelect,
    }),
    getTrendingScores(now),
    prisma.catalogItem.findMany({ where: VISIBLE, select: { tags: true } }),
    prisma.catalogSource.findMany({
      where: { hiddenAt: null, items: { some: { hiddenAt: null } } },
      orderBy: [{ stars: "desc" }, { repo: "asc" }],
      select: sourceSelect,
    }),
  ]);

  const rank = new Map(scores.map((row, index) => [row.id, index]));
  const adds = new Map(scores.map((row) => [row.id, row.adds]));
  const items: DiscoverItem[] = rows.map((row) => ({
    ...listItem(row),
    addsThisWeek: adds.get(row.id) ?? 0,
  }));
  if (sort === "trending") {
    // An item added since the scores were read goes last.
    const order = (item: DiscoverItem) => rank.get(item.id) ?? Infinity;
    items.sort((a, b) => order(a) - order(b));
  }

  // Unfiltered, the list has every item the scores do.
  const byId = new Map(items.map((item) => [item.id, item]));
  const trending = hasDiscoverFilters(params)
    ? []
    : scores
        .filter((row) => row.adds > 0)
        .slice(0, TRENDING_SIZE)
        .flatMap((row) => byId.get(row.id) ?? []);

  return {
    items,
    trending,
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
  /** Videos on how to use it; its page plays the first. */
  videos: CatalogVideo[];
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
    ...listItem({ ...row, source }),
    syncedAt,
    videos: readVideos(row.videos),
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
 * linked to the item. Records the add for Trending, once per person: adding
 * it again makes another copy but leaves the first add's time as it was.
 * Throws CatalogCopyError when it can't be copied. Returns the new prompt's
 * ID.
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
  return addToOwnLibrary(
    userId,
    copy,
    libraryCopyNote(copyable.repo),
    now,
    (tx) =>
      tx.catalogAdd.createMany({
        data: [{ itemId: item.id, userId, createdAt: now }],
        skipDuplicates: true,
      }),
  );
}
