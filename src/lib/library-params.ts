// The URL state of a page of prompts (the library or a folder): its sort, grid
// or list view, the page number, on a folder's page whether to include prompts
// from its subfolders, and on the library page its search and filters.
// Kept in the URL so a view can be bookmarked, shared and survives a reload.

import { isPromptSort, type PromptSort } from "@/lib/prompts/schemas";
import { normalizeSearch } from "@/lib/search";

export type LibraryView = "grid" | "list";

/** Whether a prompt needs any of the chosen tags, or all of them. */
export type TagMatch = "any" | "all";

/** The library page's filters. A folder or category left out means any. */
export type LibraryFilters = {
  /** A folder's ID, or null for prompts in no folder. */
  folder?: string | null;
  /** A category's ID, or null for prompts with no category. */
  category?: string | null;
  /** Tag IDs, in the order they were chosen. */
  tags: string[];
  match: TagMatch;
  /** Only favorite prompts. */
  favorites: boolean;
};

export const NO_FILTERS: LibraryFilters = {
  tags: [],
  match: "any",
  favorites: false,
};

/** At most this many tags in one filter; the rest of a longer URL is ignored. */
export const MAX_TAG_FILTERS = 20;

export type LibraryParams = {
  /**
   * The sort in the URL. Without one, a list uses the sort the user chose
   * last; see getMyLibrarySort.
   */
  sort?: PromptSort;
  view: LibraryView;
  page: number;
  /**
   * Include prompts in subfolders: a folder page's, or on the library page the
   * filtered folder's.
   */
  subfolders: boolean;
  /** Only the library page has filters. */
  filters?: LibraryFilters;
  /** What's typed in the search box, tidied up. Only the library page has it. */
  search?: string;
};

type SearchParams = Record<string, string | string[] | undefined>;

/** In the URL, `?folder=none` and `?category=none` mean "in none". */
const NONE = "none";

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const every = (value: string | string[] | undefined) =>
  value === undefined ? [] : Array.isArray(value) ? value : [value];

/** An ID, null for "none", or undefined when the parameter is missing or blank. */
function idOrNone(value: string | undefined): string | null | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  return trimmed === NONE ? null : trimmed;
}

/**
 * Reads `?sort=`, `?view=`, `?page=` and `?subfolders=`, falling back to
 * defaults for anything invalid. An invalid sort is left out.
 */
export function parseLibraryParams(searchParams: SearchParams): LibraryParams {
  const sort = first(searchParams.sort);
  const view = first(searchParams.view) === "list" ? "list" : "grid";
  const page = Number.parseInt(first(searchParams.page) ?? "", 10);
  return {
    ...(isPromptSort(sort) && { sort }),
    view,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    subfolders: first(searchParams.subfolders) === "1",
  };
}

/**
 * Reads the library's filters: `?folder=`, `?category=` (an ID or `none`),
 * `?tag=` once per tag, `?match=all` and `?favorites=1`. It doesn't check that
 * the IDs exist; see keepKnownFilters.
 */
export function parseLibraryFilters(
  searchParams: SearchParams,
): LibraryFilters {
  const folder = idOrNone(first(searchParams.folder));
  const category = idOrNone(first(searchParams.category));
  const tags = [
    ...new Set(
      every(searchParams.tag)
        .map((tag) => tag.trim())
        .filter(Boolean),
    ),
  ].slice(0, MAX_TAG_FILTERS);
  return {
    ...(folder !== undefined && { folder }),
    ...(category !== undefined && { category }),
    tags,
    match: first(searchParams.match) === "all" ? "all" : "any",
    favorites: first(searchParams.favorites) === "1",
  };
}

/** The library's search, `?q=`, tidied up; undefined when there's none. */
export function parseLibrarySearch(
  searchParams: SearchParams,
): string | undefined {
  return normalizeSearch(first(searchParams.q));
}

/** Whether any filter narrows the library. The search isn't a filter. */
export function hasFilters(filters: LibraryFilters | undefined): boolean {
  return (
    filters !== undefined &&
    (filters.folder !== undefined ||
      filters.category !== undefined ||
      filters.tags.length > 0 ||
      filters.favorites)
  );
}

/**
 * Drops filters on folders, categories or tags the user doesn't have (deleted
 * since the link was made, or someone else's), so they don't hide everything.
 */
export function keepKnownFilters(
  filters: LibraryFilters,
  known: { folderIds: string[]; categoryIds: string[]; tagIds: string[] },
): LibraryFilters {
  const { folder, category, ...rest } = filters;
  const folders = new Set(known.folderIds);
  const categories = new Set(known.categoryIds);
  const tags = new Set(known.tagIds);
  return {
    ...rest,
    ...(folder !== undefined &&
      (folder === null || folders.has(folder)) && { folder }),
    ...(category !== undefined &&
      (category === null || categories.has(category)) && { category }),
    tags: filters.tags.filter((tag) => tags.has(tag)),
  };
}

/** What the prompt list query needs for these filters. */
export type PromptFilter = {
  folderId?: string | null;
  folderIds?: string[];
  categoryId?: string | null;
  tagIds?: string[];
  tagMatch?: TagMatch;
  favoritesOnly?: boolean;
};

/**
 * The prompt list query for these filters. `folderIds` are the filtered folder
 * and every folder inside it, when its subfolders' prompts are included.
 */
export function filterQuery(
  filters: LibraryFilters,
  folderIds?: string[],
): PromptFilter {
  return {
    ...(filters.folder !== undefined &&
      (folderIds ? { folderIds } : { folderId: filters.folder })),
    ...(filters.category !== undefined && { categoryId: filters.category }),
    ...(filters.tags.length > 0 && {
      tagIds: filters.tags,
      tagMatch: filters.match,
    }),
    ...(filters.favorites && { favoritesOnly: true }),
  };
}

/**
 * The URL for these params on a prompt list page, the library ("/") unless
 * another path is given, such as a folder's page. Defaults are left out. A
 * sort is kept whenever there's one, even "updated", so a link shows the list
 * in the same order to anyone who opens it.
 */
export function libraryHref(
  { sort, view, page, subfolders, filters, search }: LibraryParams,
  path = "/",
): string {
  const params = new URLSearchParams();
  if (search) params.set("q", search);
  if (filters?.folder !== undefined) {
    params.set("folder", filters.folder ?? NONE);
  }
  if (subfolders) params.set("subfolders", "1");
  if (filters?.category !== undefined) {
    params.set("category", filters.category ?? NONE);
  }
  for (const tag of filters?.tags ?? []) params.append("tag", tag);
  if (filters?.tags.length && filters.match === "all") {
    params.set("match", "all");
  }
  if (filters?.favorites) params.set("favorites", "1");
  if (sort) params.set("sort", sort);
  if (view !== "grid") params.set("view", view);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
