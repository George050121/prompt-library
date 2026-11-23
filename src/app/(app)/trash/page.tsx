import { Trash2 } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { TrashItemActions } from "@/components/prompts/trash-item-actions";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import { listMyTrash } from "@/lib/prompts/queries";
import { daysUntilPurge, purgeDate, TRASH_DAYS } from "@/lib/prompts/trash";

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

const firstLine = (text: string) => text.trim().split("\n")[0] ?? "";

async function TrashList() {
  const items = await listMyTrash();
  const now = new Date();

  if (items.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-10 text-center">
        <Trash2 className="size-8 text-muted-foreground" aria-hidden />
        <h2 className="font-medium">The trash is empty</h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          Prompts you delete show up here, so you can restore them for{" "}
          {TRASH_DAYS} days.
        </p>
      </div>
    );
  }

  return (
    <ul
      aria-label="Deleted prompts"
      className="divide-y overflow-hidden rounded-xl border bg-card"
    >
      {items.map((item) => {
        const purgeAt = purgeDate(item.deletedAt);
        return (
          <li
            key={item.id}
            className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0 space-y-0.5">
              <p className="truncate font-medium">{item.title}</p>
              <p className="truncate text-sm text-muted-foreground">
                {firstLine(item.body)}
              </p>
              <p className="text-xs text-muted-foreground">
                Deleted{" "}
                <time
                  dateTime={item.deletedAt.toISOString()}
                  title={formatDateTime(item.deletedAt)}
                >
                  {formatRelativeTime(item.deletedAt, now)}
                </time>{" "}
                · Deleted for good in{" "}
                <time
                  dateTime={purgeAt.toISOString()}
                  title={formatDateTime(purgeAt)}
                >
                  {pluralize(daysUntilPurge(item.deletedAt, now), "day")}
                </time>
              </p>
            </div>
            <TrashItemActions
              prompt={{
                id: item.id,
                title: item.title,
                versionCount: item.versionCount,
              }}
            />
          </li>
        );
      })}
    </ul>
  );
}

function TrashSkeleton() {
  return (
    <div
      className="divide-y rounded-xl border"
      aria-busy="true"
      aria-label="Loading the trash"
    >
      {[0, 1, 2].map((row) => (
        <div key={row} className="space-y-2 p-4">
          <Skeleton className="h-4 w-1/3" />
          <Skeleton className="h-3 w-2/3" />
        </div>
      ))}
    </div>
  );
}
