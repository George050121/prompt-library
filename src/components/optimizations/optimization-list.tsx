import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatRelativeTime, modelName } from "@/lib/format";
import type { OptimizationSummary } from "@/lib/optimizations/service";
import { optimizationHref } from "@/lib/optimizations/paths";
import { historyHref } from "@/lib/prompts/history-params";

const statuses = {
  PENDING: {
    label: "Pending",
    className:
      "border-amber-300 text-amber-900 dark:border-amber-500/40 dark:text-amber-300",
  },
  ACCEPTED: { label: "Accepted", className: "" },
  DISCARDED: { label: "Discarded", className: "text-muted-foreground" },
} as const;

/**
 * A prompt's optimization runs: when, toward which goal, what changed and
 * what became of each. A run's summary opens its review screen again, and an
 * accepted one links to the version it created.
 */
export function OptimizationList({
  promptId,
  runs,
  now,
}: {
  promptId: string;
  runs: OptimizationSummary[];
  now: Date;
}) {
  return (
    <ol className="divide-y rounded-xl border">
      {runs.map((run) => {
        const status = statuses[run.status];
        return (
          <li key={run.id} className="flex flex-col gap-1.5 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Badge
                variant={run.status === "ACCEPTED" ? "secondary" : "outline"}
                className={status.className}
              >
                {status.label}
              </Badge>
              <span className="min-w-0 break-words text-muted-foreground">
                {run.goal ? (
                  <>
                    Goal: <span className="text-foreground">{run.goal}</span>
                  </>
                ) : (
                  "No particular goal"
                )}
              </span>
            </div>
            <Link
              href={optimizationHref(promptId, run.id)}
              className="line-clamp-2 font-medium break-words underline-offset-4 hover:underline"
            >
              {run.summary}
            </Link>
            <p className="flex flex-wrap gap-x-1.5 text-xs text-muted-foreground">
              <time
                dateTime={run.createdAt.toISOString()}
                title={formatDateTime(run.createdAt)}
              >
                {formatRelativeTime(run.createdAt, now)}
              </time>
              <span aria-hidden>·</span>
              <span>From version {run.inputVersion}</span>
              <span aria-hidden>·</span>
              <span>{modelName(run.model)}</span>
              {run.resultVersion !== null ? (
                <>
                  <span aria-hidden>·</span>
                  <Link
                    href={historyHref(promptId, { version: run.resultVersion })}
                    className="underline underline-offset-4 hover:text-foreground"
                  >
                    Saved as version {run.resultVersion}
                  </Link>
                </>
              ) : null}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
