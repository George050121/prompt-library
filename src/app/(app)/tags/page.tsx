import type { Metadata } from "next";
import { Suspense } from "react";

import { TagManager } from "@/components/tags/tag-manager";
import { Skeleton } from "@/components/ui/skeleton";
import { listMyTags } from "@/lib/tags/queries";

export const metadata: Metadata = { title: "Tags" };

export default function TagsPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tags</h1>
        <p className="text-sm text-muted-foreground">
          Rename, merge and delete your tags. Click one to see its prompts.
        </p>
      </div>
      {/* Reads the session, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<TagsSkeleton />}>
        <AllTags />
      </Suspense>
    </div>
  );
}

async function AllTags() {
  return <TagManager tags={await listMyTags()} />;
}

function TagsSkeleton() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-busy="true"
      aria-label="Loading tags"
    >
      <Skeleton className="h-8 w-full max-w-sm" />
      <div className="divide-y rounded-xl border">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className="flex items-center gap-3 px-4 py-4">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="ml-auto h-4 w-16" />
          </div>
        ))}
      </div>
    </div>
  );
}
