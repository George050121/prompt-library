import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PromptForm } from "@/components/prompts/prompt-form";
import { PromptFormSkeleton } from "@/components/prompts/prompt-form-skeleton";
import { Skeleton } from "@/components/ui/skeleton";
import { libraryPath } from "@/lib/library/paths";
import { getMyLibraries } from "@/lib/library/queries";
import { getMyPromptFormOptions } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "New prompt" };

type SearchParams = PageProps<"/prompts/new">["searchParams"];

const first = (value: string | string[] | undefined) =>
  (Array.isArray(value) ? value[0] : value) || undefined;

/**
 * Where a new prompt goes. `?folder=` is the folder it was started from: the
 * form starts with it selected, and Back and Cancel return to it. Its
 * library is the prompt's. Otherwise `?workspace=` is the workspace it was
 * started from, or it goes in the user's own library.
 */
async function newPromptPlace(searchParams: SearchParams) {
  const [query, libraries] = await Promise.all([
    searchParams,
    getMyLibraries(),
  ]);
  const folderId = first(query.folder);
  const workspaceId = first(query.workspace);
  const library =
    (folderId &&
      libraries.find((choice) =>
        choice.folders.some((folder) => folder.id === folderId),
      )) ||
    libraries.find((choice) => choice.workspaceId === workspaceId) ||
    libraries[0]!;
  const folder = library.folders.find((option) => option.id === folderId);
  return { library, folder };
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
        <Suspense fallback={null}>
          <SharedNote searchParams={searchParams} />
        </Suspense>
      </div>
      <Suspense fallback={<PromptFormSkeleton />}>
        <NewPromptForm searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function BackLink({ searchParams }: { searchParams: SearchParams }) {
  const { library, folder } = await newPromptPlace(searchParams);
  const href = folder
    ? `/folders/${folder.id}`
    : libraryPath(library.workspaceId);
  const label = folder
    ? (folder.path.split(" / ").at(-1) ?? folder.path)
    : library.workspaceId === null
      ? "All prompts"
      : library.name;
  return (
    <Link
      href={href}
      className="inline-flex w-fit max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4 shrink-0" aria-hidden />
      <span className="truncate">{label}</span>
    </Link>
  );
}

/** For a prompt in a workspace: who will see it. */
async function SharedNote({ searchParams }: { searchParams: SearchParams }) {
  const { library } = await newPromptPlace(searchParams);
  if (library.workspaceId === null) return null;
  return (
    <p className="text-sm text-muted-foreground">
      In {library.name}: everyone there can see, change and use it.
    </p>
  );
}

async function NewPromptForm({ searchParams }: { searchParams: SearchParams }) {
  const { library, folder } = await newPromptPlace(searchParams);
  const options = await getMyPromptFormOptions(library.workspaceId);
  const back = folder
    ? `/folders/${folder.id}`
    : libraryPath(library.workspaceId);
  return (
    // A new key for a different folder or library starts a fresh form.
    <PromptForm
      key={`${library.workspaceId ?? "own"} ${folder?.id ?? "no-folder"}`}
      options={options}
      cancelHref={back}
      defaultFolderId={folder?.id}
      workspaceId={library.workspaceId ?? undefined}
    />
  );
}
