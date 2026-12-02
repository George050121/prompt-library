import { Folder, Users } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { categoryStyle } from "@/lib/category-colors";
import { formatDateTime, formatRelativeTime, pluralize } from "@/lib/format";
import type { PromptSort } from "@/lib/prompts/schemas";
import type { PromptDTO } from "@/lib/prompts/service";
import { highlightParts } from "@/lib/search";
import { cn } from "@/lib/utils";

import { Highlight } from "./highlight";

// Small pieces of prompt metadata shared by the card and list views.

export function CategoryBadge({
  category,
  className,
}: {
  category: NonNullable<PromptDTO["category"]>;
  className?: string;
}) {
  const style = categoryStyle(category.color);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium",
        style.badge,
        className,
      )}
    >
      <span className={cn("size-1.5 rounded-full", style.dot)} aria-hidden />
      {category.name}
    </span>
  );
}

export function FolderLabel({
  folder,
}: {
  folder: NonNullable<PromptDTO["folder"]>;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <Folder className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">Folder: </span>
      <span className="truncate">{folder.name}</span>
    </span>
  );
}

/** The workspace a prompt is in, where prompts from several libraries show. */
export function WorkspaceLabel({
  workspace,
}: {
  workspace: NonNullable<PromptDTO["workspace"]>;
}) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <Users className="size-3.5 shrink-0" aria-hidden />
      <span className="sr-only">Workspace: </span>
      <span className="truncate">{workspace.name}</span>
    </span>
  );
}

const tagMatches = (name: string, matches: ReadonlySet<string>) =>
  highlightParts(name, matches).some((part) => part.match);

/**
 * A prompt's tags as chips, showing at most `max` and a "+N" for the rest,
 * each linking to the prompts with that tag. On a card or row, the chips sit
 * above its stretched title link (`relative`), so they can be clicked on their
 * own. On a search result, the tags that match come first, highlighted.
 */
export function TagList({
  tags,
  max = 3,
  matches,
}: {
  tags: PromptDTO["tags"];
  max?: number;
  /** A search result's matching words. */
  matches?: ReadonlySet<string>;
}) {
  if (tags.length === 0) return null;
  const ordered = matches?.size
    ? [
        ...tags.filter((tag) => tagMatches(tag.name, matches)),
        ...tags.filter((tag) => !tagMatches(tag.name, matches)),
      ]
    : tags;
  const shown = ordered.slice(0, max);
  const hidden = tags.length - shown.length;
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Tags">
      {shown.map((tag) => (
        <li key={tag.id}>
          <Badge
            variant="secondary"
            className="relative font-normal outline-none hover:bg-secondary/70 focus-visible:ring-[3px]"
            render={<Link href={`/tags/${tag.id}`} />}
          >
            {/* One piece, so the badge's gap doesn't split the "#" off. */}
            <span>
              #<Highlight text={tag.name} matches={matches} />
            </span>
          </Badge>
        </li>
      ))}
      {hidden > 0 ? (
        <li>
          <Badge
            variant="outline"
            className="font-normal"
            title={ordered
              .slice(max)
              .map((tag) => `#${tag.name}`)
              .join(" ")}
          >
            +{hidden}
          </Badge>
        </li>
      ) : null}
    </ul>
  );
}

export function UpdatedAt({
  date,
  now,
  className,
}: {
  date: Date;
  now: Date;
  className?: string;
}) {
  return (
    <time
      dateTime={date.toISOString()}
      title={`Updated ${formatDateTime(date)}`}
      className={cn("whitespace-nowrap", className)}
    >
      {formatRelativeTime(date, now)}
    </time>
  );
}

/**
 * On a card or row, what the list's sort goes by: when the prompt was
 * updated (also for the title sort), when it was created, how many times it
 * was used, or when it was used last.
 */
export function SortDetail({
  prompt,
  sort,
  now,
  className,
}: {
  prompt: Pick<
    PromptDTO,
    "createdAt" | "updatedAt" | "usageCount" | "lastUsedAt"
  >;
  sort: PromptSort;
  now: Date;
  className?: string;
}) {
  const { lastUsedAt } = prompt;
  const classes = cn("whitespace-nowrap", className);
  switch (sort) {
    case "created":
      return (
        <time
          dateTime={prompt.createdAt.toISOString()}
          title={`Created ${formatDateTime(prompt.createdAt)}`}
          className={classes}
        >
          Created {formatRelativeTime(prompt.createdAt, now)}
        </time>
      );
    case "most-used":
      return (
        <span
          title={
            lastUsedAt ? `Last used ${formatDateTime(lastUsedAt)}` : undefined
          }
          className={classes}
        >
          {prompt.usageCount > 0
            ? `Used ${pluralize(prompt.usageCount, "time")}`
            : "Not used yet"}
        </span>
      );
    case "recently-used":
      return lastUsedAt ? (
        <time
          dateTime={lastUsedAt.toISOString()}
          title={`Last used ${formatDateTime(lastUsedAt)}`}
          className={classes}
        >
          Used {formatRelativeTime(lastUsedAt, now)}
        </time>
      ) : (
        <span className={classes}>Not used yet</span>
      );
    default:
      return (
        <UpdatedAt date={prompt.updatedAt} now={now} className={className} />
      );
  }
}
