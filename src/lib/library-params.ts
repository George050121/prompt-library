// The URL state of a page of prompts (the library or a folder): grid or list
// view, the page number, and on a folder's page whether to include prompts
// from its subfolders.
// Kept in the URL so a view can be bookmarked, shared and survives a reload.

export type LibraryView = "grid" | "list";

export type LibraryParams = {
  view: LibraryView;
  page: number;
  /** Include prompts in subfolders. Only folder pages use it. */
  subfolders: boolean;
};

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/**
 * Reads `?view=`, `?page=` and `?subfolders=`, falling back to defaults for
 * anything invalid.
 */
export function parseLibraryParams(searchParams: SearchParams): LibraryParams {
  const view = first(searchParams.view) === "list" ? "list" : "grid";
  const page = Number.parseInt(first(searchParams.page) ?? "", 10);
  return {
    view,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    subfolders: first(searchParams.subfolders) === "1",
  };
}

/**
 * The URL for these params on a prompt list page, the library ("/") unless
 * another path is given, such as a folder's page. Defaults are left out.
 */
export function libraryHref(
  { view, page, subfolders }: LibraryParams,
  path = "/",
): string {
  const params = new URLSearchParams();
  if (subfolders) params.set("subfolders", "1");
  if (view !== "grid") params.set("view", view);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
