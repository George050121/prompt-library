import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import {
  historyHref,
  type HistoryView,
  versionSourceLabel,
} from "@/lib/prompts/history-params";
import type { VersionSummary } from "@/lib/prompts/service";
import { cn } from "@/lib/utils";

/** A prompt's versions, newest first. Each opens that version. */
export function VersionList({
  promptId,
  versions,
  selected,
  view,
  now,
}: {
  promptId: string;
  versions: VersionSummary[];
  selected: number;
  view: HistoryView;
  now: Date;
}) {
  const current = versions[0]?.version;
  return (
    <nav aria-labelledby="versions-heading" className="min-w-0">
      <h2
        id="versions-heading"
        className="mb-2 text-sm font-medium text-muted-foreground"
      >
        {pluralize(versions.length, "version")}
      </h2>
      <ol className="max-h-80 space-y-1 overflow-y-auto rounded-xl border p-1 lg:max-h-none">
        {versions.map((version) => {
          const active = version.version === selected;
          return (
            <li key={version.id}>
              <Link
                href={historyHref(promptId, { version: version.version, view })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "block rounded-lg px-3 py-2 text-sm transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                  active && "bg-muted",
                )}
              >
                <span className="flex items-center gap-2">
                  <span className="font-medium">Version {version.version}</span>
                  {version.version === current ? (
                    <Badge variant="secondary">Current</Badge>
                  ) : null}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  {versionSourceLabel(version.source, version.version)} ·{" "}
                  <time
                    dateTime={version.createdAt.toISOString()}
                    title={formatDateTime(version.createdAt)}
                  >
                    {formatRelativeTime(version.createdAt, now)}
                  </time>
                </span>
                {version.note ? (
                  <span className="mt-1 line-clamp-2 block text-xs break-words">
                    {version.note}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
