// The URL state of Discover (PRO-58): what's typed in its search box, the
// workflow tag and the source it's filtered by, and how it's sorted (PRO-59).
// Kept in the URL so a view can be bookmarked and shared, and Back undoes a
// change. Used on the server and in the browser.

import { normalizeSearch } from "@/lib/search";

/** How Discover can be sorted. Trending is the default (PRO-59). */
export const DISCOVER_SORTS = ["trending", "stars", "newest"] as const;
export type DiscoverSort = (typeof DISCOVER_SORTS)[number];
export const DEFAULT_DISCOVER_SORT: DiscoverSort = "trending";

/** What the sort menu calls each sort. */
export const DISCOVER_SORT_LABELS: Record<DiscoverSort, string> = {
  trending: "Trending",
  stars: "Most stars",
  newest: "Newest",
};

export type DiscoverParams = {
  /** What's typed in the search box, tidied up. */
  search?: string;
  /** A workflow tag, such as "planning". */
  tag?: string;
  /** A source's key, such as "mattpocock-skills". */
  source?: string;
  /** How it's sorted, unless it's the default, Trending. */
  sort?: Exclude<DiscoverSort, "trending">;
};

type SearchParams = Record<string, string | string[] | undefined>;

// Longer than any tag or source key; a longer value can't match one.
const MAX_VALUE_LENGTH = 100;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** A tag or source key from the URL, or undefined if it's blank or too long. */
function value(raw: string | undefined): string | undefined {
  const trimmed = raw?.trim();
  return trimmed && trimmed.length <= MAX_VALUE_LENGTH ? trimmed : undefined;
}

/** A sort from the URL. Anything else, Trending included, is the default. */
function sortValue(raw: string | undefined): DiscoverParams["sort"] {
  return raw === "stars" || raw === "newest" ? raw : undefined;
}

/**
 * Reads `?q=`, `?tag=`, `?source=` and `?sort=`, leaving out blank values
 * and the default sort.
 */
export function parseDiscoverParams(
  searchParams: SearchParams,
): DiscoverParams {
  const params: DiscoverParams = {};
  const search = normalizeSearch(first(searchParams.q));
  const tag = value(first(searchParams.tag));
  const source = value(first(searchParams.source));
  const sort = sortValue(first(searchParams.sort));
  if (search) params.search = search;
  if (tag) params.tag = tag;
  if (source) params.source = source;
  if (sort) params.sort = sort;
  return params;
}

/** How these params sort Discover. */
export function discoverSort(params: DiscoverParams): DiscoverSort {
  return params.sort ?? DEFAULT_DISCOVER_SORT;
}

/** Whether Discover is searched or filtered. Sorting doesn't count. */
export function hasDiscoverFilters(params: DiscoverParams): boolean {
  return Boolean(params.search || params.tag || params.source);
}

/** Discover's URL for these params, such as "/discover?tag=planning". */
export function discoverHref(params: DiscoverParams): string {
  const query = new URLSearchParams();
  if (params.search) query.set("q", params.search);
  if (params.tag) query.set("tag", params.tag);
  if (params.source) query.set("source", params.source);
  if (params.sort) query.set("sort", params.sort);
  const text = query.toString();
  return text ? `/discover?${text}` : "/discover";
}
