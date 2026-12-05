import type { Metadata } from "next";
import { Suspense } from "react";

import { GetStartedGuide } from "@/components/get-started/get-started-guide";
import { LibrarySkeleton } from "@/components/prompts/library-skeleton";
import { LibraryView } from "@/components/prompts/library-view";

export const metadata: Metadata = { title: "All prompts" };

export default function LibraryPage({ searchParams }: PageProps<"/">) {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <h1 className="text-2xl font-semibold tracking-tight">All prompts</h1>
      {/* The checklist for new users (PRO-56). Nothing shows while it loads,
          or once they've hidden it. */}
      <Suspense fallback={null}>
        <GetStartedGuide searchParams={searchParams} />
      </Suspense>
      {/* Reads the session and the URL (the search and filters), so it streams
          in behind a Suspense boundary. */}
      <Suspense fallback={<LibrarySkeleton />}>
        <LibraryView searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
