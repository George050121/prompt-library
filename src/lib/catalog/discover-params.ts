// The URL state of Discover (PRO-58): what's typed in its search box, and the
// workflow tag and the source it's filtered by. Kept in the URL so a view can
// be bookmarked and shared, and Back undoes a change. Used on the server and
// in the browser.

import { normalizeSearch } from "@/lib/search";

export type DiscoverParams = {
  /** What's typed in the search box, tidied up. */
  search?: string;
  /** A workflow tag, such as "planning". */
  tag?: string;
  /** A source's key, such as "mattpocock-skills". */
  source?: string;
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

/** Reads `?q=`, `?tag=` and `?source=`, leaving out blank values. */
export function parseDiscoverParams(
  searchParams: SearchParams,
): DiscoverParams {
  const params: DiscoverParams = {};
  const search = normalizeSearch(first(searchParams.q));
  const tag = value(first(searchParams.tag));
  const source = value(first(searchParams.source));
  if (search) params.search = search;
  if (tag) params.tag = tag;
  if (source) params.source = source;
  return params;
}

/** Whether Discover is searched or filtered. */
export function hasDiscoverFilters(params: DiscoverParams): boolean {
  return Boolean(params.search || params.tag || params.source);
}

/** Discover's URL for these params, such as "/discover?tag=planning". */
export function discoverHref(params: DiscoverParams): string {
  const query = new URLSearchParams();
  if (params.search) query.set("q", params.search);
  if (params.tag) query.set("tag", params.tag);
  if (params.source) query.set("source", params.source);
  const text = query.toString();
  return text ? `/discover?${text}` : "/discover";
}
