// The library page's URL state: grid or list view, and the page number.
// Kept in the URL so a view can be bookmarked, shared and survives a reload.

export type LibraryView = "grid" | "list";

export type LibraryParams = { view: LibraryView; page: number };

type SearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/** Reads `?view=` and `?page=`, falling back to defaults for anything invalid. */
export function parseLibraryParams(searchParams: SearchParams): LibraryParams {
  const view = first(searchParams.view) === "list" ? "list" : "grid";
  const page = Number.parseInt(first(searchParams.page) ?? "", 10);
  return { view, page: Number.isFinite(page) && page > 0 ? page : 1 };
}

/** The library URL for these params, leaving out defaults ("/" for grid, page 1). */
export function libraryHref({ view, page }: LibraryParams): string {
  const params = new URLSearchParams();
  if (view !== "grid") params.set("view", view);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/?${query}` : "/";
}
