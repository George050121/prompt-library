import { Folder } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { categoryStyle } from "@/lib/category-colors";
import { formatDateTime, formatRelativeTime } from "@/lib/format";
import type { PromptDTO } from "@/lib/prompts/service";
import { cn } from "@/lib/utils";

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

/** Tag chips, showing at most `max` and a "+N" for the rest. */
/**
 * A prompt's tags as chips, each linking to the prompts with that tag. On a
 * card or row, the chips sit above its stretched title link (`relative`), so
 * they can be clicked on their own.
 */
export function TagList({
  tags,
  max = 3,
}: {
  tags: PromptDTO["tags"];
  max?: number;
}) {
  if (tags.length === 0) return null;
  const shown = tags.slice(0, max);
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
            #{tag.name}
          </Badge>
        </li>
      ))}
      {hidden > 0 ? (
        <li>
          <Badge
            variant="outline"
            className="font-normal"
            title={tags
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
