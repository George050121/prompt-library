import { FunnelX, Library, Plus, SearchX, Upload, Users } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/empty-state";
import { AddStarterPromptsButton } from "@/components/starter-prompts/add-starter-prompts-button";
import { buttonVariants } from "@/components/ui/button";
import { findFolderPath, treeIds } from "@/lib/folder-tree";
import { getMyFolderTree } from "@/lib/folders/queries";
import { shorten } from "@/lib/format";
import {
  filterQuery,
  hasFilters,
  keepKnownFilters,
  libraryHref,
  NO_FILTERS,
  parseLibraryFilters,
  parseLibraryParams,
  parseLibrarySearch,
} from "@/lib/library-params";
import { libraryPath, newPromptPath } from "@/lib/library/paths";
import type { WorkspaceRef } from "@/lib/library/types";
import { getMyPromptFormOptions } from "@/lib/prompts/queries";
import { STARTER_PROMPT_COUNT } from "@/lib/starter-prompts/data";

import { LibraryFilterBar } from "./library-filters";
import { PromptLibrary } from "./prompt-library";

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * A library's list of prompts, with its search, filters, sorting and paging
 * in the URL: the signed-in user's own (All prompts), or a workspace's. A
 * search of the user's own library also finds prompts in their workspaces,
 * each labelled with its workspace. Reads the session and the URL, so it
 * must sit inside <Suspense>.
 */
export async function LibraryView({
  searchParams,
  workspace = null,
}: {
  searchParams: Promise<SearchParams>;
  /** The workspace whose prompts to show, or null for the user's own. */
  workspace?: WorkspaceRef | null;
}) {
  const workspaceId = workspace?.id ?? null;
  const path = libraryPath(workspaceId);
  const [query, folders, options] = await Promise.all([
    searchParams,
    getMyFolderTree(workspaceId),
    getMyPromptFormOptions(workspaceId),
  ]);
  const requested = parseLibraryParams(query);
  const filters = keepKnownFilters(parseLibraryFilters(query), {
    folderIds: treeIds(folders),
    categoryIds: options.categories.map((category) => category.id),
    tagIds: options.tags.map((tag) => tag.id),
  });
  const folder =
    typeof filters.folder === "string"
      ? findFolderPath(folders, filters.folder).at(-1)
      : undefined;
  // "Include subfolders" only means something for a folder that has some.
  const subfolders =
    requested.subfolders && folder !== undefined && folder.children.length > 0;
  const search = parseLibrarySearch(query);
  const params = { ...requested, subfolders, filters, search };
  const narrowed = hasFilters(filters);
  const clearFilters = libraryHref(
    { ...params, page: 1, subfolders: false, filters: NO_FILTERS },
    path,
  );
  const clearSearch = libraryHref(
    { ...params, page: 1, search: undefined },
    path,
  );
  const outline = buttonVariants({ variant: "outline" });
  const newPrompt = newPromptPath(workspaceId);

  return (
    <PromptLibrary
      params={params}
      workspaceId={workspaceId}
      // Searching their own library looks in their workspaces too.
      everywhere={workspaceId === null && search !== undefined}
      {...filterQuery(
        filters,
        subfolders && folder ? treeIds([folder]) : undefined,
      )}
      search={search}
      filtered={narrowed || search !== undefined}
      path={path}
      toolbar={
        <LibraryFilterBar
          params={params}
          folders={folders}
          categories={options.categories}
          tags={options.tags}
          path={path}
        />
      }
      empty={
        search !== undefined ? (
          <EmptyState
            icon={SearchX}
            title={
              narrowed
                ? `No prompts match “${shorten(search)}” with these filters`
                : `No prompts match “${shorten(search)}”`
            }
            description={
              narrowed
                ? "Try other words, or clear the filters to search the whole library."
                : "Check the spelling, or try other words."
            }
          >
            <div className="flex flex-wrap justify-center gap-2">
              {narrowed ? (
                <Link href={clearFilters} className={outline}>
                  Clear filters
                </Link>
              ) : null}
              <Link href={clearSearch} className={outline}>
                Clear search
              </Link>
            </div>
          </EmptyState>
        ) : narrowed ? (
          <EmptyState
            icon={FunnelX}
            title="No prompts match these filters"
            description="Try removing a filter, or clear them all."
          >
            <Link href={clearFilters} className={outline}>
              Clear filters
            </Link>
          </EmptyState>
        ) : workspace ? (
          <EmptyState
            icon={Users}
            title={`Nothing in ${shorten(workspace.name)} yet`}
            description="Share prompts by moving them here: choose Move to… on a prompt or folder in your library, or drag it onto the workspace in the sidebar. Or write one here."
          >
            <div className="flex flex-wrap justify-center gap-2">
              <Link href={newPrompt} className={buttonVariants()}>
                <Plus data-icon="inline-start" aria-hidden />
                New prompt
              </Link>
              <Link href="/" className={outline}>
                <Library data-icon="inline-start" aria-hidden />
                Your library
              </Link>
            </div>
          </EmptyState>
        ) : (
          <EmptyState
            icon={Library}
            title="Your library is empty"
            description={`Start with ${STARTER_PROMPT_COUNT} ready-made prompts for writing, work, coding, learning, planning and job hunting, or add your own.`}
          >
            <div className="flex flex-wrap justify-center gap-2">
              <AddStarterPromptsButton />
              <Link href={newPrompt} className={outline}>
                <Plus data-icon="inline-start" aria-hidden />
                Create a prompt
              </Link>
              <Link href="/import" className={outline}>
                <Upload data-icon="inline-start" aria-hidden />
                Import prompts
              </Link>
            </div>
          </EmptyState>
        )
      }
    />
  );
}
