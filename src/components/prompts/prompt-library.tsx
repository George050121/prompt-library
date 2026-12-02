import { redirect } from "next/navigation";

import { pluralize } from "@/lib/format";
import { getMyLibraries } from "@/lib/library/queries";
import {
  type LibraryParams,
  libraryHref,
  type TagMatch,
} from "@/lib/library-params";
import {
  getMyLibrarySort,
  getMyPromptFormOptions,
  listMyPrompts,
} from "@/lib/prompts/queries";
import {
  DEFAULT_PROMPT_SORT,
  PROMPT_SORTS,
  type PromptSort,
} from "@/lib/prompts/schemas";

import { Pagination, ViewToggle } from "./library-controls";
import { PromptCard } from "./prompt-card";
import { PromptList } from "./prompt-list";
import { SortMenu } from "./sort-menu";

const PAGE_SIZE = 24;

/**
 * A page of a library's prompts as a grid or list, sorted, with paging: the
 * whole library (perhaps searched and filtered), one folder's, category's or
 * tag's prompts, or the prompts in no folder. The library is the signed-in
 * user's own, or a workspace's (`workspaceId`); with `everywhere`, it's every
 * library they can see, such as for a search of everything. It's sorted by
 * the URL's sort, or else the one the user chose last; search results come
 * best match first instead. Reads the session, so it must sit inside
 * <Suspense>.
 */
export async function PromptLibrary({
  params,
  workspaceId = null,
  everywhere = false,
  folderId,
  folderIds,
  categoryId,
  tagIds,
  tagMatch,
  favoritesOnly,
  search,
  filtered = false,
  path = "/",
  toolbar,
  controls,
  empty,
}: {
  params: LibraryParams;
  /** The workspace whose prompts to show, or null for the user's own. */
  workspaceId?: string | null;
  /**
   * Prompts from every library the user can see, not just `workspaceId`'s,
   * each showing which workspace it's in.
   */
  everywhere?: boolean;
  /** Only this folder's prompts, or null for prompts in no folder. */
  folderId?: string | null;
  /** Only prompts in these folders, such as a folder and its subfolders. */
  folderIds?: string[];
  /** Only this category's prompts, or null for prompts with no category. */
  categoryId?: string | null;
  /** Only prompts with any of these tags, or all of them with tagMatch "all". */
  tagIds?: string[];
  tagMatch?: TagMatch;
  /** Only favorite prompts. */
  favoritesOnly?: boolean;
  /** Only prompts that match this search, best match first. */
  search?: string;
  /**
   * Whether the user searched or filtered the list, so the count says
   * "matching".
   */
  filtered?: boolean;
  /** The page's path, for the view and paging links. */
  path?: string;
  /**
   * Shown above the prompts, such as the library's filters. Left out when there
   * are no prompts and nothing is filtered.
   */
  toolbar?: React.ReactNode;
  /** More controls, shown before the grid and list switch. */
  controls?: React.ReactNode;
  /** What to show when there are no prompts (or none match). */
  empty: React.ReactNode;
}) {
  // A search's results come best match first, so they have no sort.
  const sort = search
    ? undefined
    : (params.sort ?? (await getMyLibrarySort()) ?? DEFAULT_PROMPT_SORT);
  const [result, options, libraries] = await Promise.all([
    listMyPrompts(
      {
        ...(sort && { sort }),
        page: params.page,
        pageSize: PAGE_SIZE,
        ...(folderId !== undefined && { folderId }),
        ...(folderIds && { folderIds }),
        ...(categoryId !== undefined && { categoryId }),
        ...(tagIds && { tagIds }),
        ...(tagMatch && { tagMatch }),
        ...(favoritesOnly && { favoritesOnly }),
        ...(search && { search }),
      },
      workspaceId,
      { everywhere },
    ),
    // Categories and tags for the list's actions.
    getMyPromptFormOptions(workspaceId),
    // Where each prompt can be moved to.
    getMyLibraries(),
  ]);
  const now = new Date();

  if (result.total === 0) {
    if (!filtered) return empty;
    return (
      <div className="space-y-4">
        {toolbar}
        {empty}
      </div>
    );
  }

  // A page past the end (for example after deleting prompts): go to the last page.
  const lastPage = Math.ceil(result.total / PAGE_SIZE);
  if (params.page > lastPage) {
    redirect(libraryHref({ ...params, page: lastPage }, path));
  }

  return (
    // A container, so the grid's columns follow the room it has, not the
    // window: with the sidebar open on a tablet, that's one column.
    <div className="@container space-y-4">
      {toolbar}
      <div className="flex items-center justify-between gap-4">
        {/* The heading for the prompts below it, between the page's title
            and each prompt's. */}
        <h2
          className="shrink-0 text-sm font-normal text-muted-foreground"
          aria-live="polite"
        >
          {pluralize(result.total, filtered ? "matching prompt" : "prompt")}
        </h2>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {controls}
          {sort ? (
            <SortMenu sort={sort} hrefs={sortHrefs(params, path)} />
          ) : null}
          <ViewToggle params={params} path={path} />
        </div>
      </div>

      {params.view === "grid" ? (
        <ul className="grid gap-4 @xl:grid-cols-2 @4xl:grid-cols-3">
          {result.items.map((prompt) => (
            <li key={prompt.id}>
              <PromptCard
                prompt={prompt}
                sort={sort}
                now={now}
                libraries={libraries}
                workspaceId={workspaceId}
              />
            </li>
          ))}
        </ul>
      ) : (
        <PromptList
          prompts={result.items}
          sort={sort}
          now={now}
          options={options}
          libraries={libraries}
          workspaceId={workspaceId}
        />
      )}

      <Pagination
        params={params}
        total={result.total}
        pageSize={PAGE_SIZE}
        path={path}
      />
    </div>
  );
}

/** The list's URL with each sort, back on the first page. */
function sortHrefs(
  params: LibraryParams,
  path: string,
): Record<PromptSort, string> {
  return Object.fromEntries(
    PROMPT_SORTS.map((sort) => [
      sort,
      libraryHref({ ...params, sort, page: 1 }, path),
    ]),
  ) as Record<PromptSort, string>;
}
