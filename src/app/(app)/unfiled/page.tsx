import { Inbox } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { parseLibraryParams } from "@/lib/library-params";

export const metadata: Metadata = { title: "Unfiled" };

// Prompts that aren't in any folder.
export default function UnfiledPage({ searchParams }: PageProps<"/unfiled">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Unfiled</h1>
        <p className="text-sm text-muted-foreground">
          Prompts that aren&rsquo;t in any folder.
        </p>
      </div>
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<LibrarySkeleton />}>
        <UnfiledPrompts searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function UnfiledPrompts({
  searchParams,
}: Pick<PageProps<"/unfiled">, "searchParams">) {
  return (
    <PromptLibrary
      params={{ ...parseLibraryParams(await searchParams), subfolders: false }}
      folderId={null}
      path="/unfiled"
      empty={
        <EmptyState
          icon={Inbox}
          title="Every prompt is in a folder"
          description="Prompts that aren't in any folder show up here."
        >
          <AllPromptsLink />
        </EmptyState>
      }
    />
  );
}
