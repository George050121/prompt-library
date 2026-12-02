import { Library, Trash2 } from "lucide-react";
import Link from "next/link";

import { AllPromptsLink, EmptyState } from "@/components/empty-state";
import { TrashItemActions } from "@/components/prompts/trash-item-actions";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import { libraryPath } from "@/lib/library/paths";
import { listMyTrash } from "@/lib/prompts/queries";
import { daysUntilPurge, purgeDate, TRASH_DAYS } from "@/lib/prompts/trash";

const firstLine = (text: string) => text.trim().split("\n")[0] ?? "";

/**
 * A library's trash, most recently deleted first: the signed-in user's own,
 * or a workspace's, which every member sees. Reads the session, so it must
 * sit inside <Suspense>, with TrashSkeleton as the fallback.
 */
export async function TrashList({
  workspaceId = null,
}: {
  /** The workspace whose trash to show, or null for the user's own. */
  workspaceId?: string | null;
}) {
  const items = await listMyTrash(workspaceId);
  const now = new Date();

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Trash2}
        title="The trash is empty"
        description={
          workspaceId === null
            ? `Prompts you delete show up here, so you can restore them for ${TRASH_DAYS} days.`
            : `Prompts deleted from this workspace show up here, so anyone in it can restore them for ${TRASH_DAYS} days.`
        }
      >
        {workspaceId === null ? (
          <AllPromptsLink />
        ) : (
          <Link
            href={libraryPath(workspaceId)}
            className={buttonVariants({ variant: "outline" })}
          >
            <Library data-icon="inline-start" aria-hidden />
            The workspace’s prompts
          </Link>
        )}
      </EmptyState>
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

export function TrashSkeleton() {
  return (
    <div
      className="divide-y rounded-xl border"
      aria-busy="true"
      role="status"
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
