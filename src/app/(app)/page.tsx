import { FunnelX, Library, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { LibraryFilterBar } from "@/components/prompts/library-filters";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { buttonVariants } from "@/components/ui/button";
import { findFolderPath, treeIds } from "@/lib/folder-tree";
import { getMyFolderTree } from "@/lib/folders/queries";
import {
  filterQuery,
  hasFilters,
  keepKnownFilters,
  libraryHref,
  NO_FILTERS,
  parseLibraryFilters,
  parseLibraryParams,
} from "@/lib/library-params";
import { getMyPromptFormOptions } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "All prompts" };

export default function LibraryPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">All prompts</h1>
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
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
  const params = { ...requested, subfolders, filters };
  const filtered = hasFilters(filters);

  return (
    <PromptLibrary
      params={params}
      {...filterQuery(
        filters,
        subfolders && folder ? treeIds([folder]) : undefined,
      )}
      filtered={filtered}
      toolbar={
        <LibraryFilterBar
          params={params}
          folders={folders}
          categories={options.categories}
          tags={options.tags}
        />
      }
      empty={
        filtered ? (
          <EmptyState
            icon={FunnelX}
            title="No prompts match these filters"
            description="Try removing a filter, or clear them all."
          >
            <Link
              href={libraryHref({
                ...params,
                page: 1,
                subfolders: false,
                filters: NO_FILTERS,
              })}
              className={buttonVariants({ variant: "outline" })}
            >
              Clear filters
            </Link>
          </EmptyState>
        ) : (
          <EmptyState
            icon={Library}
            title="Your library is empty"
            description="Save the prompts you use again and again, and they'll show up here."
          >
            <Link href="/prompts/new" className={buttonVariants()}>
              <Plus data-icon="inline-start" aria-hidden />
              Create your first prompt
            </Link>
          </EmptyState>
        )
      }
    />
  );
}
