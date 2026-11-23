import { FolderOpen, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyFolder } from "@/lib/folders/queries";
import { parseLibraryParams } from "@/lib/library-params";

export const metadata: Metadata = { title: "Folder" };

// A folder's prompts. PRO-19 adds the breadcrumb, subfolders and more.
export default function FolderPage({
  params,
  searchParams,
}: PageProps<"/folders/[id]">) {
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
        <FolderContents params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function FolderContents({
  params,
  searchParams,
}: PageProps<"/folders/[id]">) {
  const { id } = await params;
  const folder = await getMyFolder(id);
  if (!folder) notFound();

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight break-words">
        {folder.name}
      </h1>
      <PromptLibrary
        params={parseLibraryParams(await searchParams)}
        folderId={folder.id}
        path={`/folders/${folder.id}`}
        empty={
          <EmptyState
            icon={FolderOpen}
            title="This folder is empty"
            description="Prompts you put in this folder show up here."
          >
            <Link
              href="/prompts/new"
              className={buttonVariants({ variant: "outline" })}
            >
              <Plus data-icon="inline-start" aria-hidden />
              New prompt
            </Link>
          </EmptyState>
        }
      />
    </>
  );
}
