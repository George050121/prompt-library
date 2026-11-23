import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PromptForm } from "@/components/prompts/prompt-form";
import { PromptFormSkeleton } from "@/components/prompts/prompt-form-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { getMyFolder } from "@/lib/folders/queries";
import { getMyPromptFormOptions } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "New prompt" };

type SearchParams = PageProps<"/prompts/new">["searchParams"];

// `?folder=` is the folder the prompt was started from: the form starts with
// it selected, and Back and Cancel return to it.
async function folderParam(searchParams: SearchParams) {
  const value = (await searchParams).folder;
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

export default function NewPromptPage({
  searchParams,
}: PageProps<"/prompts/new">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-2">
        {/* Reads the URL and the session, so these stream in behind Suspense boundaries. */}
        <Suspense fallback={<Skeleton className="h-5 w-28" />}>
          <BackLink searchParams={searchParams} />
        </Suspense>
        <h1 className="text-2xl font-semibold tracking-tight">New prompt</h1>
      </div>
      <Suspense fallback={<PromptFormSkeleton />}>
        <NewPromptForm searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function BackLink({ searchParams }: { searchParams: SearchParams }) {
  const folderId = await folderParam(searchParams);
  const folder = folderId ? await getMyFolder(folderId) : null;
  return (
    <Link
      href={folder ? `/folders/${folder.id}` : "/"}
      className="inline-flex w-fit max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{folder ? folder.name : "All prompts"}</span>
    </Link>
  );
}

async function NewPromptForm({ searchParams }: { searchParams: SearchParams }) {
  const [folderId, options] = await Promise.all([
    folderParam(searchParams),
    getMyPromptFormOptions(),
  ]);
  // Only one of the user's own folders.
  const folder = options.folders.find((option) => option.id === folderId);
  return (
    // A new key for a different folder starts a fresh form.
    <PromptForm
      key={folder?.id ?? "no-folder"}
      options={options}
      cancelHref={folder ? `/folders/${folder.id}` : "/"}
      defaultFolderId={folder?.id}
    />
  );
}
