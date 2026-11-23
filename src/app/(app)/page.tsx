import { Library, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { EmptyState } from "@/components/empty-state";
import { Pagination, ViewToggle } from "@/components/prompts/library-controls";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptCard } from "@/components/prompts/prompt-card";
import { PromptList } from "@/components/prompts/prompt-list";
import { buttonVariants } from "@/components/ui/button";
import { pluralize } from "@/lib/format";
import { libraryHref, parseLibraryParams } from "@/lib/library-params";
import { listMyPrompts } from "@/lib/prompts/queries";

export const metadata: Metadata = { title: "All prompts" };

const PAGE_SIZE = 24;

export default function LibraryPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">All prompts</h1>
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<LibrarySkeleton />}>
        <PromptLibrary searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function PromptLibrary({
  searchParams,
}: Pick<PageProps<"/">, "searchParams">) {
  const params = parseLibraryParams(await searchParams);
  const result = await listMyPrompts({
    page: params.page,
    pageSize: PAGE_SIZE,
  });
  const now = new Date();

  if (result.total === 0) {
    return (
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
    );
  }

  // A page past the end (for example after deleting prompts): go to the last page.
  const lastPage = Math.ceil(result.total / PAGE_SIZE);
  if (params.page > lastPage) {
    redirect(libraryHref({ ...params, page: lastPage }));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-muted-foreground">
          {pluralize(result.total, "prompt")}
        </p>
        <ViewToggle params={params} />
      </div>

      {params.view === "grid" ? (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {result.items.map((prompt) => (
            <li key={prompt.id}>
              <PromptCard prompt={prompt} now={now} />
            </li>
          ))}
        </ul>
      ) : (
        <PromptList prompts={result.items} now={now} />
      )}

      <Pagination params={params} total={result.total} pageSize={PAGE_SIZE} />
    </div>
  );
}
