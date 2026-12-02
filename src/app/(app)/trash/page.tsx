import type { Metadata } from "next";
import { Suspense } from "react";

import { TrashList, TrashSkeleton } from "@/components/prompts/trash-list";
import { TRASH_DAYS } from "@/lib/prompts/trash";

export const metadata: Metadata = { title: "Trash" };

export default function TrashPage() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Trash</h1>
        <p className="text-sm text-muted-foreground">
          Deleted prompts stay here for {TRASH_DAYS} days, then they&rsquo;re
          deleted for good.
        </p>
      </div>
      {/* Reads the session, so it streams in behind a Suspense boundary. */}
      <Suspense fallback={<TrashSkeleton />}>
        <TrashList />
      </Suspense>
    </div>
  );
}
