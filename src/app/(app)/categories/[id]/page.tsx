import { Shapes } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyCategory } from "@/lib/categories/queries";
import { categoryStyle } from "@/lib/category-colors";
import { parseLibraryParams } from "@/lib/library-params";
import { libraryPath } from "@/lib/library/paths";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Category" };

// A category's prompts, opened from the sidebar.
export default function CategoryPage({
  params,
  searchParams,
}: PageProps<"/categories/[id]">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense
        fallback={
          <>
            <Skeleton className="h-8 w-48" />
            <LibrarySkeleton />
          </>
        }
      >
        <CategoryContents params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function CategoryContents({
  params,
  searchParams,
}: PageProps<"/categories/[id]">) {
  const { id } = await params;
  const category = await getMyCategory(id);
  if (!category) notFound();

  return (
    <>
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          Category
          {category.workspace ? (
            <>
              {" "}
              in{" "}
              <Link
                href={libraryPath(category.workspace.id)}
                className="hover:text-foreground hover:underline"
              >
                {category.workspace.name}
              </Link>
            </>
          ) : null}
        </p>
        <h1 className="flex min-w-0 items-center gap-2.5 text-2xl font-semibold tracking-tight">
          <span
            className={cn(
              "size-3 shrink-0 rounded-full",
              categoryStyle(category.color).dot,
            )}
            aria-hidden
          />
          <span className="break-words">{category.name}</span>
        </h1>
      </div>
      <PromptLibrary
        // Folders only matter on a folder's page.
        params={{
          ...parseLibraryParams(await searchParams),
          subfolders: false,
        }}
        workspaceId={category.workspace?.id ?? null}
        categoryId={category.id}
        path={`/categories/${category.id}`}
        empty={
          <EmptyState
            icon={Shapes}
            title="No prompts in this category yet"
            description="Choose it in a prompt’s form, or select prompts in the list view and use Set category."
          >
            <AllPromptsLink />
          </EmptyState>
        }
      />
    </>
  );
}
