import { Library, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { buttonVariants } from "@/components/ui/button";
import { parseLibraryParams } from "@/lib/library-params";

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
  return (
    <PromptLibrary
      // Folders only matter on a folder's page.
      params={{ ...parseLibraryParams(await searchParams), subfolders: false }}
      empty={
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
      }
    />
  );
}
