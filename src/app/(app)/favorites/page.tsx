import { Star } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { PromptLibrary } from "@/components/prompts/prompt-library";
import { parseLibraryParams } from "@/lib/library-params";

export const metadata: Metadata = { title: "Favorites" };

// The prompts the user starred.
export default function FavoritesPage({
  searchParams,
}: PageProps<"/favorites">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Favorites</h1>
        <p className="text-sm text-muted-foreground">
          The prompts you use most, one click away, from your library and your
          workspaces.
        </p>
      </div>
      {/* Reads the session and the URL, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<LibrarySkeleton />}>
        <FavoritePrompts searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function FavoritePrompts({
  searchParams,
}: Pick<PageProps<"/favorites">, "searchParams">) {
  return (
    <PromptLibrary
      params={{ ...parseLibraryParams(await searchParams), subfolders: false }}
      // Favorites are personal, wherever the prompts are.
      everywhere
      favoritesOnly
      path="/favorites"
      empty={
        <EmptyState
          icon={Star}
          title="No favorites yet"
          description="Star a prompt to keep it here, one click away."
        >
          <AllPromptsLink />
        </EmptyState>
      }
    />
  );
}
