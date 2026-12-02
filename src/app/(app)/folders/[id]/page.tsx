import { FolderOpen, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { FolderBreadcrumb } from "@/components/folders/folder-breadcrumb";
import { SubfolderList } from "@/components/folders/subfolder-list";
import { ExportMenu } from "@/components/import-export/export-menu";
import { SubfoldersToggle } from "@/components/prompts/library-controls";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { FolderNode } from "@/lib/folder-tree";
import { getMyFolderDetails } from "@/lib/folders/queries";
import { pluralize } from "@/lib/format";
import { libraryHref, parseLibraryParams } from "@/lib/library-params";

export const metadata: Metadata = { title: "Folder" };

export default function FolderPage({
  params,
  searchParams,
}: PageProps<"/folders/[id]">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<FolderSkeleton />}>
        <FolderContents params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** Prompts in a folder's subfolders, at every level. */
function subfolderPrompts(folder: FolderNode): number {
  return folder.children.reduce(
    (sum, child) => sum + child.promptCount + subfolderPrompts(child),
    0,
  );
}

async function FolderContents({
  params,
  searchParams,
}: PageProps<"/folders/[id]">) {
  const { id } = await params;
  const details = await getMyFolderDetails(id);
  if (!details) notFound();
  const { folder, trail, ids, workspace } = details;

  const path = `/folders/${folder.id}`;
  const hasSubfolders = folder.children.length > 0;
  const requested = parseLibraryParams(await searchParams);
  // "With subfolders" only means something when there are some.
  const libraryParams = {
    ...requested,
    subfolders: hasSubfolders && requested.subfolders,
  };
  const inSubfolders = subfolderPrompts(folder);
  const newPromptHref = `/prompts/new?folder=${encodeURIComponent(folder.id)}`;

  return (
    <>
      <div className="space-y-2">
        <FolderBreadcrumb trail={trail} current workspace={workspace} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
            {folder.name}
          </h1>
          <div className="flex flex-wrap gap-2">
            <ExportMenu folderId={folder.id} />
            <Link
              href={newPromptHref}
              className={buttonVariants({ variant: "outline" })}
            >
              <Plus data-icon="inline-start" aria-hidden />
              New prompt in this folder
            </Link>
          </div>
        </div>
      </div>

      {hasSubfolders ? <SubfolderList folders={folder.children} /> : null}

      <PromptLibrary
        params={libraryParams}
        workspaceId={workspace?.id ?? null}
        {...(libraryParams.subfolders
          ? { folderIds: ids }
          : { folderId: folder.id })}
        path={path}
        controls={
          hasSubfolders ? (
            <SubfoldersToggle params={libraryParams} path={path} />
          ) : null
        }
        empty={
          !libraryParams.subfolders && inSubfolders > 0 ? (
            <EmptyState
              icon={FolderOpen}
              title="No prompts directly in this folder"
              description={`Its subfolders have ${pluralize(inSubfolders, "prompt")}.`}
            >
              <Link
                href={libraryHref(
                  { ...libraryParams, subfolders: true, page: 1 },
                  path,
                )}
                className={buttonVariants({ variant: "outline" })}
              >
                Show prompts from subfolders
              </Link>
            </EmptyState>
          ) : (
            <EmptyState
              icon={FolderOpen}
              title="This folder is empty"
              description="Create a prompt here, or drag prompts onto this folder in the sidebar."
            >
              <Link href={newPromptHref} className={buttonVariants()}>
                <Plus data-icon="inline-start" aria-hidden />
                New prompt in this folder
              </Link>
            </EmptyState>
          )
        }
      />
    </>
  );
}

function FolderSkeleton() {
  return (
    <>
      <div className="space-y-3">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-8 w-48" />
      </div>
      <LibrarySkeleton />
    </>
  );
}
