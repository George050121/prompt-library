import { Hash } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { Skeleton } from "@/components/ui/skeleton";
import { parseLibraryParams } from "@/lib/library-params";
import { libraryPath } from "@/lib/library/paths";
import { getMyTag } from "@/lib/tags/queries";

export const metadata: Metadata = { title: "Tag" };

// The prompts with a tag, opened from a tag chip or the sidebar.
export default function TagPage({
  params,
  searchParams,
}: PageProps<"/tags/[id]">) {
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
        <TagContents params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function TagContents({ params, searchParams }: PageProps<"/tags/[id]">) {
  const { id } = await params;
  const tag = await getMyTag(id);
  if (!tag) notFound();

  return (
    <>
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          {tag.workspace ? (
            <>
              Tag in{" "}
              <Link
                href={libraryPath(tag.workspace.id)}
                className="hover:text-foreground hover:underline"
              >
                {tag.workspace.name}
              </Link>{" "}
              ·{" "}
              <Link
                href={`/workspaces/${tag.workspace.id}/categories`}
                className="hover:text-foreground hover:underline"
              >
                Manage tags
              </Link>
            </>
          ) : (
            <>
              Tag ·{" "}
              <Link
                href="/tags"
                className="hover:text-foreground hover:underline"
              >
                Manage tags
              </Link>
            </>
          )}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight break-words">
          #{tag.name}
        </h1>
      </div>
      <PromptLibrary
        // Folders only matter on a folder's page.
        params={{
          ...parseLibraryParams(await searchParams),
          subfolders: false,
        }}
        workspaceId={tag.workspace?.id ?? null}
        tagIds={[tag.id]}
        path={`/tags/${tag.id}`}
        empty={
          <EmptyState
            icon={Hash}
            title="No prompts with this tag"
            description="Add it to a prompt in the prompt's form, or select prompts in the list view and use Add tag."
          >
            <AllPromptsLink />
          </EmptyState>
        }
      />
    </>
  );
}
