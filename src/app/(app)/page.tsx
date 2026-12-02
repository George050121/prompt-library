import { FunnelX, Library, Plus, SearchX, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { LibraryFilterBar } from "@/components/prompts/library-filters";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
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
import { getMyPromptFormOptions } from "@/lib/prompts/queries";
import { STARTER_PROMPT_COUNT } from "@/lib/starter-prompts/data";

export const metadata: Metadata = { title: "All prompts" };

export default function LibraryPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">All prompts</h1>
      {/* Reads the session and the URL (the search and filters), so it streams
          in behind a Suspense boundary. */}
      <Suspense fallback={<LibrarySkeleton />}>
        <AllPrompts searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function AllPrompts({
  searchParams,
}: Pick<PageProps<"/">, "searchParams">) {
  const [query, folders, options] = await Promise.all([
    searchParams,
    getMyFolderTree(),
    getMyPromptFormOptions(),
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
  const clearFilters = libraryHref({
    ...params,
    page: 1,
    subfolders: false,
    filters: NO_FILTERS,
  });
  const clearSearch = libraryHref({ ...params, page: 1, search: undefined });
  const outline = buttonVariants({ variant: "outline" });

  return (
    <PromptLibrary
      params={params}
      {...filterQuery(
        filters,
        subfolders && folder ? treeIds([folder]) : undefined,
      )}
      search={search}
      filtered={narrowed || search !== undefined}
      toolbar={
        <LibraryFilterBar
          params={params}
          folders={folders}
          categories={options.categories}
          tags={options.tags}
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
        ) : (
          <EmptyState
            icon={Library}
            title="Your library is empty"
            description={`Start with ${STARTER_PROMPT_COUNT} ready-made prompts for writing, work, coding, learning, planning and job hunting, or add your own.`}
          >
            <div className="flex flex-wrap justify-center gap-2">
              <AddStarterPromptsButton />
              <Link href="/prompts/new" className={outline}>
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
